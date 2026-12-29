/* The foreground runner supports the native x86-64 Linux syscall ABI. */
#define _GNU_SOURCE
#include "../include/contained.h"

#include <errno.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <sched.h>
#include <signal.h>
#include <stddef.h>
#include <sys/ioctl.h>
#include <sys/syscall.h>
#include <unistd.h>

int contained_install_filter(void) {
#if defined(__x86_64__) && !defined(__ILP32__)
#define LOAD(field) BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, field))
#define MATCH(value, yes, no) BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, value, yes, no)
#define RESULT(value) BPF_STMT(BPF_RET | BPF_K, value)
#define PERMIT(value) MATCH(value, 0, 1), RESULT(SECCOMP_RET_ALLOW)
#define ALLOW(name) PERMIT(SYS_##name)
#define DENY RESULT(SECCOMP_RET_ERRNO | EPERM)
    struct sock_filter rules[] = {
        LOAD(arch), MATCH(AUDIT_ARCH_X86_64, 1, 0), RESULT(SECCOMP_RET_KILL_PROCESS),
        LOAD(nr),
        /* Only the listed native numbers match, including on x32-capable hosts. */
        ALLOW(read), ALLOW(write), ALLOW(readv), ALLOW(writev), ALLOW(pread64),
        ALLOW(close), ALLOW(lseek), ALLOW(open), ALLOW(openat), ALLOW(access),
        ALLOW(faccessat), ALLOW(faccessat2), ALLOW(fstat), ALLOW(stat), ALLOW(lstat),
        ALLOW(newfstatat), ALLOW(statx), ALLOW(statfs), ALLOW(fstatfs),
        ALLOW(getdents64), ALLOW(readlink), ALLOW(readlinkat), ALLOW(getcwd),
        ALLOW(chdir), ALLOW(fchdir), ALLOW(dup), ALLOW(dup2), ALLOW(dup3),
        ALLOW(fcntl), ALLOW(pipe), ALLOW(pipe2), ALLOW(poll), ALLOW(ppoll),
        ALLOW(select), ALLOW(pselect6), ALLOW(mmap), ALLOW(mprotect),
        ALLOW(munmap), ALLOW(mremap), ALLOW(madvise), ALLOW(brk), ALLOW(futex),
        ALLOW(arch_prctl), ALLOW(set_tid_address), ALLOW(set_robust_list), ALLOW(rseq),
        ALLOW(rt_sigaction), ALLOW(rt_sigprocmask), ALLOW(rt_sigreturn),
        ALLOW(rt_sigsuspend), ALLOW(rt_sigtimedwait), ALLOW(sigaltstack),
        ALLOW(getpid), ALLOW(getppid), ALLOW(gettid), ALLOW(getuid), ALLOW(geteuid),
        ALLOW(getgid), ALLOW(getegid), ALLOW(getgroups), ALLOW(capget),
        ALLOW(getpgid), ALLOW(setpgid), ALLOW(getpgrp), ALLOW(getsid),
        ALLOW(uname), ALLOW(sysinfo), ALLOW(getrusage), ALLOW(getrlimit),
        ALLOW(prlimit64), ALLOW(times), ALLOW(umask), ALLOW(getrandom),
        ALLOW(clock_gettime), ALLOW(gettimeofday), ALLOW(clock_nanosleep),
        ALLOW(nanosleep), ALLOW(sched_getaffinity), ALLOW(sched_yield),
        ALLOW(fork), ALLOW(vfork), ALLOW(execve), ALLOW(wait4), ALLOW(waitid),
        ALLOW(kill), ALLOW(tgkill), ALLOW(exit), ALLOW(exit_group),

        /* libc can retry clone3 with the argument-inspectable clone ABI. */
        MATCH(SYS_clone3, 0, 1), RESULT(SECCOMP_RET_ERRNO | ENOSYS),
        MATCH(SYS_ioctl, 0, 8), LOAD(args[1]),
        PERMIT(TCGETS), PERMIT(TIOCGWINSZ), PERMIT(TIOCGPGRP), DENY,
        MATCH(SYS_clone, 0, 3), LOAD(args[0]),
        BPF_STMT(BPF_ALU | BPF_AND | BPF_K, ~(unsigned)(CLONE_CHILD_SETTID |
                 CLONE_CHILD_CLEARTID | CLONE_VM | CLONE_VFORK)),
        MATCH(SIGCHLD, 1, 0), DENY, RESULT(SECCOMP_RET_ALLOW),
    };
    struct sock_fprog program = {
        .len = sizeof(rules) / sizeof(rules[0]),
        .filter = rules
    };
    return syscall(SYS_seccomp, SECCOMP_SET_MODE_FILTER, 0, &program);
#undef LOAD
#undef MATCH
#undef RESULT
#undef PERMIT
#undef ALLOW
#undef DENY
#else
    errno = ENOTSUP;
    return -1;
#endif
}
