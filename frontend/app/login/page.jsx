export const metadata = { title: 'Sign in — LinuxForge' };

const inputClass = 'mt-2 block h-11 w-full rounded-lg border border-[var(--outline-variant)] bg-[var(--background)] px-3 text-base text-[var(--on-surface)] transition-colors hover:border-[var(--outline)] focus:border-[var(--primary)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--primary)]';

export default async function LoginPage({ searchParams }) {
  const { next, error } = await searchParams;
  const invalid = error === 'invalid';

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8">
      <form
        method="post"
        action="/session"
        autoComplete="off"
        aria-labelledby="login-title"
        aria-describedby={invalid ? 'login-error' : undefined}
        className="card w-full max-w-sm p-6 shadow-xl sm:p-8"
      >
        <div className="flex items-center gap-2 font-['Space_Grotesk'] text-lg font-bold tracking-tight text-[var(--primary)] uppercase">
          <span className="material-symbols-outlined normal-case" aria-hidden="true">terminal</span>
          LinuxForge
        </div>
        <h1 id="login-title" className="mt-6 mb-5 font-['Space_Grotesk'] text-2xl font-semibold tracking-tight">
          Sign in to the dashboard
        </h1>
        {invalid && (
          <p id="login-error" role="alert" className="mb-5 text-sm text-[var(--error)]">
            Incorrect username or password. Try again.
          </p>
        )}
        <input type="hidden" name="next" value={typeof next === 'string' ? next : '/'} />
        <label className="block text-sm font-medium">
          Username
          <input
            className={inputClass}
            name="username"
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>
        <label className="mt-5 block text-sm font-medium">
          Password
          <input className={inputClass} name="password" type="password" autoComplete="off" required />
        </label>
        <button
          type="submit"
          className="mt-7 h-11 w-full cursor-pointer rounded-lg bg-[var(--primary)] text-sm font-semibold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-fixed)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--primary)] active:bg-[var(--primary-container)]"
        >
          Sign in
        </button>
      </form>
    </main>
  );
}
