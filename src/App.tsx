import { useCallback, useEffect, useState } from 'react';
import {
  apiRequest,
  isStaffState,
  loginWithPhone,
  subscribeSyncEvents,
  type AppStatePayload,
} from './client/api';
import { LoginView } from './client/components/LoginView';
import { MemberPortal } from './client/components/MemberPortal';
import { OwnerAdminDashboard } from './client/components/OwnerAdminDashboard';
import { OfflineIndicator } from './client/components/PWAInstallButton';
import type { SessionUser } from './shared/types';

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [booting, setBooting] = useState(false);

  const refreshState = useCallback(async () => {
    if (!token) return;
    try {
      const next = await apiRequest<AppStatePayload>('/api/state', { token });
      setState(next);
    } catch {
      // If token expired, sign out cleanly
      setToken(null);
      setState(null);
    }
  }, [token]);

  // Real-time Server-Sent Events subscription across Owner, Admin, and Member devices
  useEffect(() => {
    if (!token) return;
    const unsubscribe = subscribeSyncEvents(token, () => {
      void refreshState();
    });
    return () => unsubscribe();
  }, [token, refreshState]);

  // Optional ?autostart=1 support for automated testing / previewing straight into dashboard
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    if (autostart === '1' || autostart === 'owner') {
      setBooting(true);
      loginWithPhone('9000000001', 'owner123')
        .then((res) => {
          setToken(res.token);
          setState(res.state);
        })
        .catch(() => {})
        .finally(() => setBooting(false));
    } else if (autostart === 'member') {
      setBooting(true);
      loginWithPhone('9000000003', 'member123')
        .then((res) => {
          setToken(res.token);
          setState(res.state);
        })
        .catch(() => {})
        .finally(() => setBooting(false));
    }
  }, []);

  const handleLoginSuccess = (
    newToken: string,
    _user: SessionUser,
    initialState: AppStatePayload
  ) => {
    setToken(newToken);
    setState(initialState);
  };

  const handleLogout = () => {
    setToken(null);
    setState(null);
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#0A0D12] flex items-center justify-center text-sm text-slate-300">
        Loading FitFlow workspace...
      </div>
    );
  }

  return (
    <>
      {!token || !state ? (
        <LoginView onLoginSuccess={handleLoginSuccess} />
      ) : isStaffState(state) ? (
        <OwnerAdminDashboard
          state={state}
          token={token}
          onRefresh={refreshState}
          onLogout={handleLogout}
        />
      ) : (
        <MemberPortal
          state={state}
          token={token}
          onRefresh={refreshState}
          onLogout={handleLogout}
        />
      )}
      <OfflineIndicator />
    </>
  );
}
