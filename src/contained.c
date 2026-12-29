/* A foreground container owns a temporary cgroup and a private root mount. */
#define _GNU_SOURCE
#include "../include/contained.h"

#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <limits.h>
#include <linux/capability.h>
#include <linux/magic.h>
#include <pwd.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/statfs.h>
#include <sys/statvfs.h>
#include <sys/sysmacros.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

enum { SETUP_ERROR = 125 };
static const char usage[] = "Usage: mycontainer_linux contained -m ROOTFS [-u UID] -c /command [args...]\n";

struct launch {
    int root_fd;
    const char *root_path;
    char mountpoint[64];
    char cgroup[128];
    int channel[2];
    uid_t uid;
    char **command;
    sigset_t watched;
    sigset_t original_mask;
};

static int diagnose(const char *operation) {
    perror(operation);
    return SETUP_ERROR;
}

static int write_setting(const char *dir, const char *name, const char *value) {
    char path[256];
    if (snprintf(path, sizeof(path), "%s/%s", dir, name) >= (int)sizeof(path)) {
        errno = ENAMETOOLONG;
        return diagnose(name);
    }
    int fd = open(path, O_WRONLY | O_CLOEXEC);
    if (fd < 0) return diagnose(path);
    size_t length = strlen(value);
    ssize_t written = write(fd, value, length);
    if (written != (ssize_t)length) {
        if (written >= 0) errno = EIO;
        diagnose(path);
        close(fd);
        return SETUP_ERROR;
    }
    return close(fd) == 0 ? 0 : diagnose(path);
}

static int drop_privileges(uid_t uid) {
    /* Enumerate the running kernel's bounding set, including new capabilities. */
    for (int cap = 0; ; cap++) {
        if (prctl(PR_CAPBSET_READ, cap, 0L, 0L, 0L) < 0) {
            if (errno == EINVAL) break;
            return diagnose("read capability bounding set");
        }
        if (prctl(PR_CAPBSET_DROP, cap, 0L, 0L, 0L) < 0)
            return diagnose("drop bounding capability");
    }
    if (setresgid(uid, uid, uid) || setresuid(uid, uid, uid))
        return diagnose("select mapped UID/GID");
    struct __user_cap_header_struct header = { .version = _LINUX_CAPABILITY_VERSION_3 };
    struct __user_cap_data_struct empty[2] = {0};
    if (syscall(SYS_capset, &header, empty) < 0) return diagnose("clear capabilities");
    if (prctl(PR_SET_NO_NEW_PRIVS, 1L, 0L, 0L, 0L)) return diagnose("no_new_privs");
    return 0;
}

static int limit_io(const char *group, dev_t root_device) {
    char path[160];
    snprintf(path, sizeof(path), "%s/io.weight", group);
    if (access(path, F_OK) == 0) return write_setting(group, "io.weight", "default 50");
    if (errno != ENOENT) return diagnose(path);
    /* Some kernels provide blk-throttle but no proportional-weight scheduler. */
    char limit[96];
    snprintf(limit, sizeof(limit), "%u:%u rbps=16777216 wbps=16777216",
             major(root_device), minor(root_device));
    return write_setting(group, "io.max", limit);
}

static int install_root(const struct launch *cfg) {
    /* Bind sources must belong to this mount namespace. Pin the local view
       and confirm it still names the directory selected before clone. */
    int local = open(cfg->root_path, O_PATH | O_DIRECTORY | O_CLOEXEC);
    if (local < 0) return diagnose(cfg->root_path);
    struct stat original, current;
    if (fstat(cfg->root_fd, &original) || fstat(local, &current)) return diagnose("stat rootfs");
    if (original.st_dev != current.st_dev || original.st_ino != current.st_ino) {
        fputs("rootfs changed during launch\n", stderr);
        return SETUP_ERROR;
    }
    char source[64];
    snprintf(source, sizeof(source), "/proc/self/fd/%d", local);
    if (mount(NULL, "/", NULL, MS_REC | MS_PRIVATE, NULL)) return diagnose("private mounts");
    if (mount(source, cfg->mountpoint, NULL, MS_BIND, NULL)) return diagnose("bind rootfs");
    unsigned long flags = MS_BIND | MS_REMOUNT | MS_NODEV | MS_NOSUID | MS_RDONLY;
    struct statfs fs;
    if (fstatfs(cfg->root_fd, &fs)) return diagnose("rootfs mount flags");
    if (fs.f_flags & ST_NOEXEC) flags |= MS_NOEXEC;
    if (mount(NULL, cfg->mountpoint, NULL, flags, NULL)) return diagnose("read-only rootfs");
    if (chdir(cfg->mountpoint) || syscall(SYS_pivot_root, ".", "."))
        return diagnose("pivot_root");
    if (umount2(".", MNT_DETACH) || chdir("/")) return diagnose("detach old root");
    close(local);
    close(cfg->root_fd);
    return 0;
}

static int child_main(void *arg) {
    struct launch *cfg = arg;
    close(cfg->channel[0]);
    const char *hostname = strrchr(cfg->cgroup, '/') + 1;
    if (write_setting(cfg->cgroup, "cgroup.procs", "0")) return SETUP_ERROR;
    if (unshare(CLONE_NEWCGROUP)) return diagnose("cgroup namespace");
    if (sethostname(hostname, strlen(hostname))) return diagnose("hostname");
    if (install_root(cfg)) return SETUP_ERROR;
    if (setgroups(0, NULL)) return diagnose("clear supplementary groups");
    if (unshare(CLONE_NEWUSER)) return diagnose("user namespace");
    char ready;
    if (send(cfg->channel[1], "M", 1, MSG_NOSIGNAL) != 1 ||
        recv(cfg->channel[1], &ready, 1, 0) != 1 || ready != 'G') return SETUP_ERROR;
    if (drop_privileges(cfg->uid)) return SETUP_ERROR;
    if (prctl(PR_SET_PDEATHSIG, SIGKILL)) return diagnose("parent death signal");
    /* UID changes clear PDEATHSIG. Check the peer after rearming it. */
    if (recv(cfg->channel[1], &ready, 1, MSG_DONTWAIT) != -1 || errno != EAGAIN)
        return SETUP_ERROR;
    if (syscall(SYS_close_range, 3U, ~0U, 0)) return diagnose("close inherited descriptors");
    struct rlimit files = {64, 64};
    if (setrlimit(RLIMIT_NOFILE, &files)) return diagnose("RLIMIT_NOFILE");
    if (sigprocmask(SIG_SETMASK, &cfg->original_mask, NULL)) return diagnose("signal mask");
    if (contained_install_filter() != 0) return diagnose("seccomp");
    char *env[] = {"PATH=/bin:/usr/bin", "HOME=/", NULL};
    execve(cfg->command[0], cfg->command, env);
    int code = errno == ENOENT ? 127 : 126;
    perror(cfg->command[0]);
    return code;
}

static int map_identity(pid_t child, uid_t uid, const struct passwd *account) {
    char dir[64], mapping[80];
    snprintf(dir, sizeof(dir), "/proc/%ld", (long)child);
    snprintf(mapping, sizeof(mapping), "%u %u 1", uid, account->pw_uid);
    if (write_setting(dir, "uid_map", mapping) || write_setting(dir, "setgroups", "deny"))
        return SETUP_ERROR;
    snprintf(mapping, sizeof(mapping), "%u %u 1", uid, account->pw_gid);
    return write_setting(dir, "gid_map", mapping);
}

static int supervise(struct launch *cfg, const struct passwd *account) {
    enum { STACK_SIZE = 1024 * 1024 };
    char *stack = malloc(STACK_SIZE);
    if (!stack) return diagnose("clone stack");
    pid_t pid = clone(child_main, stack + STACK_SIZE,
                      CLONE_NEWNS | CLONE_NEWNET | CLONE_NEWUTS | CLONE_NEWIPC |
                      CLONE_NEWPID | SIGCHLD, cfg);
    free(stack); /* clone has a separate address space */
    if (pid < 0) return diagnose("clone namespaces");
    close(cfg->channel[1]);
    cfg->channel[1] = -1;
    char request;
    if (recv(cfg->channel[0], &request, 1, 0) == 1 && request == 'M' &&
        map_identity(pid, cfg->uid, account) == 0) {
        if (send(cfg->channel[0], "G", 1, MSG_NOSIGNAL) < 0) perror("release container");
    } else {
        shutdown(cfg->channel[0], SHUT_WR);
    }
    for (;;) {
        int status;
        pid_t done = waitpid(pid, &status, WNOHANG);
        if (done == pid)
            return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
        if (done < 0 && errno != EINTR) return diagnose("waitpid");
        int sig = sigwaitinfo(&cfg->watched, NULL);
        if (sig > 0 && sig != SIGCHLD) kill(pid, SIGKILL);
    }
}

static int prepare_supervisor(struct launch *cfg) {
    for (int fd = 0; fd < 3; fd++) {
        struct stat st;
        if (fstat(fd, &st) < 0) {
            if (errno != EBADF || open("/dev/null", O_RDWR) != fd)
                return diagnose("initialize standard streams");
        } else if (S_ISDIR(st.st_mode) || (fcntl(fd, F_GETFL) & O_PATH)) {
            fputs("standard streams cannot be directory or path descriptors\n", stderr);
            return SETUP_ERROR;
        }
    }
    sigemptyset(&cfg->watched);
    sigaddset(&cfg->watched, SIGCHLD);
    sigaddset(&cfg->watched, SIGTERM);
    sigaddset(&cfg->watched, SIGINT);
    sigaddset(&cfg->watched, SIGHUP);
    sigaddset(&cfg->watched, SIGQUIT);
    if (sigprocmask(SIG_BLOCK, &cfg->watched, &cfg->original_mask)) return diagnose("signal mask");
    if (signal(SIGCHLD, SIG_DFL) == SIG_ERR) return diagnose("SIGCHLD disposition");
    return 0;
}

int contained_cmd(int argc, char **argv) {
    struct launch cfg = {
        .root_fd = -1, .channel = {-1, -1},
        .cgroup = "/sys/fs/cgroup/linuxforge-XXXXXX",
        .mountpoint = "/tmp/linuxforge-root-XXXXXX"
    };
    const char *root = NULL;
    if (argc == 2 && strcmp(argv[1], "--help") == 0) {
        fputs(usage, stdout);
        return 0;
    }
    for (int i = 1; i + 1 < argc; i += 2) {
        if (!strcmp(argv[i], "-m")) root = argv[i + 1];
        else if (!strcmp(argv[i], "-u")) {
            const char *s = argv[i + 1];
            char *end;
            errno = 0;
            unsigned long id = strtoul(s, &end, 10);
            if (!isdigit((unsigned char)*s) || *end || errno || id >= UINT_MAX) goto invalid;
            cfg.uid = (uid_t)id;
        } else if (!strcmp(argv[i], "-c")) {
            cfg.command = &argv[i + 1];
            break;
        } else goto invalid;
    }
    if (!root || !cfg.command || cfg.command[0][0] != '/') goto invalid;
    if (geteuid() != 0) {
        fputs("contained requires Linux root privileges\n", stderr);
        return SETUP_ERROR;
    }
    if (prepare_supervisor(&cfg)) return SETUP_ERROR;
    struct passwd *account = getpwnam("nobody");
    if (!account || !account->pw_uid || !account->pw_gid) {
        fputs("contained requires an unprivileged nobody account and group\n", stderr);
        return SETUP_ERROR;
    }
    struct statfs fs;
    if (statfs("/sys/fs/cgroup", &fs)) return diagnose("cgroup filesystem");
    if (fs.f_type != CGROUP2_SUPER_MAGIC) {
        fputs("contained requires cgroup v2\n", stderr);
        return SETUP_ERROR;
    }
    cfg.root_path = root;
    cfg.root_fd = open(root, O_PATH | O_DIRECTORY | O_CLOEXEC);
    if (cfg.root_fd < 0) return diagnose(root);
    int result = SETUP_ERROR;
    struct stat selected, host;
    if (fstat(cfg.root_fd, &selected) || stat("/", &host)) {
        diagnose("stat rootfs");
        goto finish;
    }
    if (selected.st_dev == host.st_dev && selected.st_ino == host.st_ino) {
        fputs("choose a container rootfs directory distinct from the host root\n", stderr);
        goto finish;
    }
    if (!mkdtemp(cfg.cgroup)) {
        diagnose("create cgroup");
        goto finish;
    }
    if (write_setting(cfg.cgroup, "memory.max", "1073741824") ||
        write_setting(cfg.cgroup, "memory.swap.max", "0") ||
        write_setting(cfg.cgroup, "pids.max", "64") ||
        write_setting(cfg.cgroup, "cpu.weight", "25") ||
        limit_io(cfg.cgroup, selected.st_dev)) goto remove_group;
    if (!mkdtemp(cfg.mountpoint)) {
        diagnose("create mountpoint");
        goto remove_group;
    }
    if (socketpair(AF_UNIX, SOCK_SEQPACKET | SOCK_CLOEXEC, 0, cfg.channel))
        diagnose("identity mapping channel");
    else
        result = supervise(&cfg, account);
    if (cfg.channel[0] >= 0) close(cfg.channel[0]);
    if (cfg.channel[1] >= 0) close(cfg.channel[1]);
    if (rmdir(cfg.mountpoint)) result = diagnose("remove mountpoint");
remove_group:
    if (rmdir(cfg.cgroup)) result = diagnose("remove cgroup");
finish:
    close(cfg.root_fd);
    return result;
invalid:
    fputs(usage, stderr);
    return 2;
}
