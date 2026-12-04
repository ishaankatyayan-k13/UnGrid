import Head from 'next/head';
import { useState } from 'react';
import { safeDestination, configuredOrigin, checkTransport, activeAccount } from '../server/auth-http';

const errors = {
  setup: 'Google sign-in needs configuration. Ask the workspace owner to check the Google credentials and HTTPS address.',
  signin: 'Sign-in was cancelled or expired. Start again to continue.',
  busy: 'There have been several sign-in attempts. Wait a minute, then try again.',
};

export async function getServerSideProps({ req, res, query }) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const returnTo = safeDestination(query.returnTo);
  const secure = Boolean(checkTransport(req));
  if (secure && activeAccount(req.headers.cookie)) return { redirect: { destination: returnTo, permanent:false } };
  const ready = Boolean(secure && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && !process.env.VERCEL);
  const message = Object.hasOwn(errors, query.error) ? errors[query.error] : ready ? '' :
    configuredOrigin() && !secure ? 'Open the configured HTTPS address to sign in.' : errors.setup;
  return { props: { returnTo, ready, message } };
}

export default function Login({ returnTo, ready, message }) {
  const [pending, setPending] = useState(false);
  return <>
    <Head><title>Sign in · UnGrid</title><meta name="viewport" content="width=device-width, initial-scale=1"/>
      <link rel="stylesheet" href="/theme-tokens.css"/><link rel="stylesheet" href="/login.css"/></Head>
    <main className="login"><section aria-labelledby="login-title">
      <span className="brand">UnGrid</span>
      <h1 id="login-title">Sign in to your workspace</h1>
      <p>Open your workbooks and saved projects.</p>
      <form method="post" action="/api/auth/start" onSubmit={event => {
        if (location.hash && !returnTo.includes('#')) event.currentTarget.elements.returnTo.value = returnTo + location.hash;
        setPending(true);
      }}>
        <input type="hidden" name="returnTo" value={returnTo}/>
        <button disabled={pending || !ready}>{pending ? 'Opening Google…' : 'Continue with Google'}</button>
      </form>
      <p className="privacy">We only read your name, email and profile picture.</p>
      {message && <p role="status">{message}</p>}
    </section></main>
    <script defer src="/login-appearance.js"/>
  </>;
}
