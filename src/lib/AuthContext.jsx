import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { App } from '@capacitor/app';
import { base44 } from '@/api/base44Client';
import { supabase } from '@/lib/supabaseClient';

const AuthContext = createContext();
const MOBILE_RETURN_TO_KEY = 'nexyrium_mobile_return_to';
const MOBILE_PENDING_REDIRECT_KEY = 'nexyrium_mobile_pending_redirect';
const MAX_DEBUG_ENTRIES = 12;

const sanitizeAuthUrl = (url) => {
  try {
    const parsedUrl = new URL(url);
    const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
    const searchParams = parsedUrl.searchParams;

    if (hashParams.has('access_token')) hashParams.set('access_token', '[hidden]');
    if (hashParams.has('refresh_token')) hashParams.set('refresh_token', '[hidden]');
    if (hashParams.has('provider_token')) hashParams.set('provider_token', '[hidden]');
    if (searchParams.has('code')) searchParams.set('code', '[hidden]');

    parsedUrl.hash = hashParams.toString() ? `#${hashParams.toString()}` : '';
    return parsedUrl.toString();
  } catch {
    return '[unreadable auth url]';
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null);
  const [authDebug, setAuthDebug] = useState([]);

  const addAuthDebug = useCallback((step, details = '') => {
    const entry = {
      step,
      details,
      timestamp: new Date().toLocaleTimeString(),
    };
    setAuthDebug((current) => [...current.slice(-(MAX_DEBUG_ENTRIES - 1)), entry]);
    console.log('[AUTH DEBUG]', step, details);
  }, []);

  const checkUserAuth = useCallback(async () => {
    try {
      setIsLoadingAuth(true);
      addAuthDebug('getSession', 'starting');

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;

      if (!sessionData?.session) {
        addAuthDebug('getSession', 'no session');
        setUser(null);
        setIsAuthenticated(false);
        setAuthError({ type: 'auth_required', message: 'Please sign in first' });
        setIsLoadingAuth(false);
        setAuthChecked(true);
        return false;
      }

      addAuthDebug('getSession', 'session found');
      const currentUser = await base44.auth.me();
      addAuthDebug('profile', currentUser?.email || 'loaded');

      setUser(currentUser);
      setIsAuthenticated(true);
      setAuthError(null);
      setIsLoadingAuth(false);
      setAuthChecked(true);

      const pendingRedirect = window.sessionStorage.getItem(MOBILE_PENDING_REDIRECT_KEY);
      if (pendingRedirect) {
        window.sessionStorage.removeItem(MOBILE_PENDING_REDIRECT_KEY);
        const currentPath = `${window.location.pathname}${window.location.search}`;
        addAuthDebug('redirect', pendingRedirect);
        if (currentPath !== pendingRedirect) {
          window.location.replace(pendingRedirect);
        }
      }

      return true;
    } catch (error) {
      console.error('User auth check failed:', error);
      addAuthDebug('authError', error.message || String(error));
      setUser(null);
      setIsLoadingAuth(false);
      setIsAuthenticated(false);
      setAuthChecked(true);
      setAuthError({
        type: 'auth_required',
        message: 'Please sign in first',
      });
      return false;
    }
  }, [addAuthDebug]);

  const checkAppState = useCallback(async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      setAppPublicSettings({ id: 'local-app', public_settings: { mode: 'local' } });
      await checkUserAuth();
      setIsLoadingPublicSettings(false);
    } catch (error) {
      console.error('Unexpected error:', error);
      addAuthDebug('appStateError', error.message || String(error));
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred',
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  }, [addAuthDebug, checkUserAuth]);

  useEffect(() => {
    checkAppState();

    const handleAuthUrl = async (url) => {
      try {
        addAuthDebug('callback received', sanitizeAuthUrl(url));

        const callbackUrl = new URL(url);
        const hashParams = new URLSearchParams(callbackUrl.hash.replace(/^#/, ''));
        const code = callbackUrl.searchParams.get('code');
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        const errorDescription =
          callbackUrl.searchParams.get('error_description') ||
          callbackUrl.searchParams.get('error') ||
          hashParams.get('error_description') ||
          hashParams.get('error');
        const returnTo =
          window.sessionStorage.getItem(MOBILE_RETURN_TO_KEY) ||
          callbackUrl.searchParams.get('returnTo') ||
          '/';

        const isNativeCallback =
          callbackUrl.hostname === 'login-callback' ||
          callbackUrl.pathname === '/login-callback' ||
          callbackUrl.protocol === 'com.nexyrium.ai:';

        addAuthDebug(
          'callback parsed',
          `native=${isNativeCallback} code=${Boolean(code)} token=${Boolean(accessToken)} refresh=${Boolean(refreshToken)}`
        );

        if (!isNativeCallback && !code && !accessToken && !errorDescription) return false;

        if (errorDescription) {
          throw new Error(errorDescription);
        }

        if (code) {
          addAuthDebug('code exchange', 'starting');
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
          window.sessionStorage.setItem(MOBILE_PENDING_REDIRECT_KEY, returnTo);
          addAuthDebug('code exchange', 'success');
        }

        if (!code && accessToken && refreshToken) {
          addAuthDebug('token session', 'starting');
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
          addAuthDebug('token session', 'success');
          window.sessionStorage.setItem(MOBILE_PENDING_REDIRECT_KEY, '/');
        }

        window.sessionStorage.removeItem(MOBILE_RETURN_TO_KEY);
        await checkUserAuth();
        return true;
      } catch (error) {
        console.error('Mobile OAuth callback handling failed:', error);
        addAuthDebug('callback error', error.message || String(error));
        setAuthError({
          type: 'auth_required',
          message: 'Please sign in first',
        });
        setIsLoadingAuth(false);
        setAuthChecked(true);
        return true;
      }
    };

    App.getLaunchUrl().then((launch) => {
      if (launch?.url) {
        addAuthDebug('launch url', 'found');
        handleAuthUrl(launch.url);
      } else {
        addAuthDebug('launch url', 'none');
      }
    });

    const removeAppListenerPromise = App.addListener('appUrlOpen', ({ url }) => {
      handleAuthUrl(url);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      addAuthDebug('auth state', `${event}: ${session ? 'session' : 'no session'}`);
      if (!session) {
        setUser(null);
        setIsAuthenticated(false);
        setAuthError({ type: 'auth_required', message: 'Please sign in first' });
        setAuthChecked(true);
        setIsLoadingAuth(false);
        return;
      }
      checkUserAuth();
    });

    return () => {
      removeAppListenerPromise.then((handle) => handle.remove());
      listener.subscription.unsubscribe();
    };
  }, [addAuthDebug, checkAppState, checkUserAuth]);

  const logout = async (shouldRedirect = true) => {
    await supabase.auth.signOut();
    setUser(null);
    setIsAuthenticated(false);
    if (shouldRedirect) {
      window.location.href = '/login';
    }
  };

  const navigateToLogin = (returnTo) => {
    const target = returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login';
    window.location.href = target;
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated,
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      authChecked,
      authDebug,
      addAuthDebug,
      logout,
      navigateToLogin,
      checkUserAuth,
      checkAppState,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
