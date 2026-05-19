import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';

const MOBILE_OAUTH_CALLBACK = 'com.nexyrium.ai://login-callback';
const MOBILE_RETURN_TO_KEY = 'nexyrium_mobile_return_to';
const AUTH_DEBUG_BUILD = 'auth-token-fix-v3';

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { authDebug, addAuthDebug } = useAuth();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const params = new URLSearchParams(location.search);
  const returnTo = params.get('returnTo') || '/';

  useEffect(() => {
    const completeWebOAuth = async () => {
      if (Capacitor.isNativePlatform()) {
        addAuthDebug('login page', 'native mode');
        return;
      }

      const code = params.get('code');
      const errorDescription = params.get('error_description') || params.get('error');
      const storedReturnTo = window.sessionStorage.getItem(MOBILE_RETURN_TO_KEY) || returnTo;

      if (errorDescription) {
        addAuthDebug('web oauth error', errorDescription);
        setMessage(`Please sign in first. ${errorDescription}`);
        return;
      }

      if (code) {
        try {
          addAuthDebug('web code exchange', 'starting');
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
          window.sessionStorage.removeItem(MOBILE_RETURN_TO_KEY);
          addAuthDebug('web code exchange', 'success');
          navigate(storedReturnTo, { replace: true });
          return;
        } catch (error) {
          console.error('OAuth code exchange failed:', error);
          addAuthDebug('web code error', error.message || String(error));
          setMessage('Please sign in first. Google login could not be completed, try again.');
          return;
        }
      }

      const { data } = await supabase.auth.getSession();
      addAuthDebug('login session check', data?.session ? 'session found' : 'no session');
      if (data?.session) {
        navigate(storedReturnTo, { replace: true });
      }
    };

    completeWebOAuth();
  }, [addAuthDebug, navigate, location.search, returnTo]);

  const signInWithGoogle = async () => {
    setLoading(true);
    setMessage('');

    const redirectTo = Capacitor.isNativePlatform()
      ? MOBILE_OAUTH_CALLBACK
      : `${window.location.origin}${returnTo}`;

    if (Capacitor.isNativePlatform()) {
      window.sessionStorage.setItem(MOBILE_RETURN_TO_KEY, returnTo);
    }

    addAuthDebug('google sign-in', redirectTo);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });

    if (error) {
      addAuthDebug('google sign-in error', error.message || String(error));
      setMessage('Please sign in first. Google login failed, try again.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 py-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
            <span className="text-primary-foreground text-sm font-bold">N</span>
          </div>
          <p className="font-semibold">Nexyrium AI</p>
        </div>

        <h1 className="text-lg font-semibold mb-1">Sign in</h1>
        <p className="text-sm text-muted-foreground mb-4">Please sign in first to continue.</p>
        {message ? <p className="text-sm text-destructive mb-3">{message}</p> : null}

        <Button className="w-full" onClick={signInWithGoogle} disabled={loading}>
          {loading ? 'Redirecting...' : 'Continue with Google'}
        </Button>

        <div className="mt-4 rounded-xl border border-dashed border-border bg-muted/30 p-3 text-xs text-muted-foreground">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="font-medium text-foreground">Auth debug</p>
            <span className="text-[10px] uppercase tracking-wide">
              {Capacitor.isNativePlatform() ? 'mobile' : 'web'} | {AUTH_DEBUG_BUILD}
            </span>
          </div>

          {authDebug?.length ? (
            <div className="max-h-44 space-y-1.5 overflow-auto pr-1">
              {authDebug.slice(-8).map((entry, index) => (
                <div key={`${entry.timestamp}-${index}`} className="break-words leading-snug">
                  <span className="text-muted-foreground/80">{entry.timestamp}</span>
                  <span className="mx-1 text-muted-foreground/50">|</span>
                  <span className="font-medium text-foreground">{entry.step}</span>
                  {entry.details ? <span> - {entry.details}</span> : null}
                </div>
              ))}
            </div>
          ) : (
            <p>No auth events yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
