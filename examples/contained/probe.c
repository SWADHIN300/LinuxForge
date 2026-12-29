/* A static payload for trying the foreground runner with an empty rootfs. */
#include <errno.h>
#include <stdio.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/statvfs.h>
#include <unistd.h>

int main(int argc, char **argv) {
    char host[256];
    struct rlimit files;
    if (gethostname(host, sizeof(host)) || getrlimit(RLIMIT_NOFILE, &files)) return 1;
    printf("hostname=%s pid=%ld uid=%u gid=%u files=%lu/%lu\n", host, (long)getpid(),
           getuid(), getgid(), (unsigned long)files.rlim_cur, (unsigned long)files.rlim_max);
    for (int i = 1; i < argc; i++) printf("argv[%d]=%s\n", i, argv[i]);

    int pair[2];
    int filtered = socketpair(AF_UNIX, SOCK_STREAM, 0, pair) == -1 && errno == EPERM;
    struct statvfs root;
    int readonly = statvfs("/", &root) == 0 && (root.f_flag & ST_RDONLY);
    printf("seccomp_check=%s rootfs_readonly=%s\n", filtered ? "ok" : "failed",
           readonly ? "ok" : "failed");
    fflush(stdout);
    /* Holding stdin open lets the host inspect the live process. */
    char byte;
    if (read(STDIN_FILENO, &byte, 1) < 0) return 1;
    return filtered && readonly ? 0 : 1;
}
