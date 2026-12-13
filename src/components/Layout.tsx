import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  ClipboardList,
  FileClock,
  Home,
  LogOut,
  Menu,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Plus,
  RotateCcw,
  Shield,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canAccessAdministration } from '../services/permissions';
import type { StaffPresence } from '../types';
import { Logo } from './Logo';
import { StaffAvatar } from './StaffAvatar';
import { StaffDirectoryDrawer } from './StaffDirectoryDrawer';
import { AudioCallPanel } from './AudioCallPanel';
import { NotificationCenter } from './NotificationCenter';
import { PresenceStatusLabel, formatDuration } from './StatusIndicator';

export const Layout: React.FC = () => {
  const {
    currentUser,
    workspaceError,
    supabaseConfigured,
    isOnline,
    simulatedOffline,
    toggleSimulatedOffline,
    logout,
    refreshWorkspace,
    latestToastNotification,
    dismissToastNotification,
    markNotificationRead,
    isDirectoryOpen,
    setDirectoryOpen,
    setCallCenterOpen,
    activeCall,
    acceptIncomingCall,
    rejectIncomingCall,
    resetDemoData,
    updateOwnPresence,
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!currentUser) return null;

  const isAdmin = canAccessAdministration(currentUser);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-[#08783e] text-white'
        : 'text-slate-700 hover:bg-green-50 hover:text-[#08783e]'
    }`;
  const directoryNavClass = `flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
    isDirectoryOpen
      ? 'bg-[#08783e] text-white'
      : 'text-slate-700 hover:bg-green-50 hover:text-[#08783e]'
  }`;

  return (
    <div className="min-h-screen flex bg-[#edf1ee] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-56 lg:flex-col lg:fixed lg:top-14 lg:bottom-0 lg:left-0 bg-white border-r border-slate-200 z-30">
        {/* Top brand area */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[#08783e] uppercase tracking-wide">
            <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Dome Ultra Centre</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {supabaseConfigured
              ? 'Internal Pilot · Supabase Connected'
              : 'Internal Pilot · Demo Workspace'}
          </p>
        </div>

        {/* Primary Sidebar Navigation — strictly Home, Verification History, Administration (admin only) */}
        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary Sidebar">
          <p className="px-3 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-[0.12em]">
            Workspace
          </p>
          <NavLink to="/" end className={navLinkClass}>
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Home</span>
          </NavLink>

          <NavLink to="/requests/new" className={navLinkClass}>
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>New Verification Request</span>
          </NavLink>

          <Link
            to="/#verification-queue"
            className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              location.pathname === '/' && location.hash === '#verification-queue'
                ? 'bg-[#08783e] text-white'
                : 'text-slate-700 hover:bg-green-50 hover:text-[#08783e]'
            }`}
          >
            <ClipboardList className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Pending Reviews</span>
          </Link>

          <NavLink to="/history" className={navLinkClass}>
            <FileClock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Verification History</span>
          </NavLink>

          <button
            type="button"
            onClick={() => setDirectoryOpen(true)}
            className={directoryNavClass}
          >
            <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Office Colleagues</span>
          </button>

          {isAdmin && (
            <>
              <p className="px-3 pt-4 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-[0.12em]">
                Administration
              </p>
              <NavLink to="/admin" className={navLinkClass}>
                <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Administration</span>
              </NavLink>
            </>
          )}
        </nav>

        {/* Bottom Storage Mode Notice & Sync / Reset */}
        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-2.5 bg-slate-50/70">
          {supabaseConfigured ? (
            <>
              <div>
                <p className="font-semibold text-slate-800">Supabase Backend Active</p>
                <p className="mt-0.5 leading-relaxed">
                  Authenticated multi-user PostgreSQL, RLS, private storage, and Realtime sync.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshWorkspace()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#0C2340] bg-white border border-slate-300 rounded hover:bg-slate-100 transition-colors"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Refresh Workspace</span>
              </button>
            </>
          ) : (
            <>
              <div>
                <p className="font-semibold text-slate-800">Local Prototype Storage</p>
                <p className="mt-0.5 leading-relaxed">
                  Demo changes persist locally in this browser only. Configure Supabase env vars for
                  multi-user storage.
                </p>
              </div>
              {confirmReset ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      resetDemoData();
                      setConfirmReset(false);
                      navigate('/');
                    }}
                    className="flex-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#CE1126] rounded hover:bg-[#a80e1f]"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#0C2340] bg-white border border-slate-300 rounded hover:bg-slate-100 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset Local Data</span>
                </button>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <Logo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50">
              <p className="text-xs font-semibold text-[#0C2340]">
                Dome Ultra DVLA Centre
              </p>
              <p className="text-xs text-slate-500">
                {supabaseConfigured
                  ? 'Internal Pilot · Supabase Connected'
                  : 'Internal Pilot · Demo Mode'}
              </p>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Mobile Navigation">
              <NavLink
                to="/"
                end
                className={directoryNavClass}
                onClick={() => setMobileMenuOpen(false)}
              >
                <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Home</span>
              </NavLink>
              <NavLink
                to="/requests/new"
                className={navLinkClass}
                onClick={() => setMobileMenuOpen(false)}
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>New Verification Request</span>
              </NavLink>
              <Link
                to="/#verification-queue"
                className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  location.pathname === '/' && location.hash === '#verification-queue'
                    ? 'bg-[#08783e] text-white'
                    : 'text-slate-700 hover:bg-green-50 hover:text-[#08783e]'
                }`}
                onClick={() => setMobileMenuOpen(false)}
              >
                <ClipboardList className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Pending Reviews</span>
              </Link>
              <NavLink
                to="/history"
                className={navLinkClass}
                onClick={() => setMobileMenuOpen(false)}
              >
                <FileClock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Verification History</span>
              </NavLink>
              <button
                type="button"
                onClick={() => {
                  setDirectoryOpen(true);
                  setMobileMenuOpen(false);
                }}
                className={directoryNavClass}
              >
                <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Office Colleagues</span>
              </button>
              {isAdmin && (
                <NavLink
                  to="/admin"
                  className={navLinkClass}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Shield className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Administration</span>
                </NavLink>
              )}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-56 pt-14 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 bg-gradient-to-r from-[#064b2c] via-[#08783e] to-[#078840] border-b border-green-900/30 px-4 sm:px-6 flex items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-2 rounded-md text-white hover:bg-white/10"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          <div className="hidden lg:block">
            <Logo lightText />
          </div>
            <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              Vehicle Verification System
              </p>
            <p className="text-[11px] text-green-100 hidden sm:block truncate">
              {supabaseConfigured ? 'Operations dashboard' : 'Operations dashboard · Local storage'}
              </p>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Online / Offline Indicator (clickable to test offline mode) */}
            <button
              type="button"
              onClick={toggleSimulatedOffline}
              title={
                simulatedOffline
                  ? 'Simulated offline mode active. Click to restore online status.'
                  : 'Connection online. Click to simulate offline state.'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                isOnline
                    ? 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                    : 'bg-red-50 text-[#CE1126] border-red-200 hover:bg-red-100'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Offline</span>
                </>
              )}
            </button>

            {/* Staff Directory Quick Access */}
            <button
              type="button"
              onClick={() => setDirectoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-white/10 border border-white/20 rounded-md hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">Staff Directory</span>
            </button>

            {/* Audio Call Desk Button */}
            <button
              type="button"
              onClick={() => setCallCenterOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                activeCall.status === 'connected'
                  ? 'bg-[#006B3F] text-white border-[#006B3F]'
                  : activeCall.status === 'calling' || activeCall.status === 'ringing'
                    ? 'bg-amber-600 text-white border-amber-700'
                    : activeCall.status === 'failed'
                      ? 'bg-[#CE1126] text-white border-[#CE1126]'
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
              }`}
              title="Open Internal Audio Call & Screen Share Desk"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">
                {activeCall.status === 'connected'
                  ? `In Call (${formatDuration(activeCall.elapsedSeconds)})`
                  : activeCall.status === 'ringing'
                    ? 'Ringing (Incoming)'
                    : activeCall.status === 'calling'
                      ? 'Calling...'
                      : activeCall.status === 'failed'
                        ? 'Call Failed'
                        : 'Audio Desk'}
              </span>
            </button>

            {/* Notifications */}
            <NotificationCenter />

            {/* Logged-in Profile */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-md border border-white/20 bg-white/10 hover:bg-white/20 transition-colors"
              >
                <StaffAvatar
                  name={currentUser.fullName}
                  color={currentUser.avatarColor}
                  size="sm"
                />
                <div className="hidden sm:block text-left min-w-0">
                  <p className="text-xs font-semibold text-white truncate max-w-[130px]">
                    {currentUser.fullName}
                  </p>
                  <p className="text-[11px] text-green-100 truncate max-w-[130px]">
                    {currentUser.role} · {currentUser.presence}
                  </p>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-md shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                    <p className="text-xs font-semibold text-slate-900">
                      {currentUser.fullName}
                    </p>
                    <p className="text-xs text-slate-600">{currentUser.role}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {currentUser.department} · Ext. {currentUser.extension}
                    </p>
                    <div className="mt-2">
                      <PresenceStatusLabel presence={currentUser.presence} />
                    </div>
                  </div>
                  <div className="px-4 py-3 border-b border-slate-200 space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600">
                      Availability Status
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['Online', 'Busy', 'Away', 'Offline'] as StaffPresence[]).map(
                        (status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => void updateOwnPresence(status)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded border text-left transition-colors ${
                              currentUser.presence === status
                                ? 'bg-[#0C2340] text-white border-[#0C2340]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {status}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  <div className="p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void logout();
                        navigate('/login');
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#CE1126] hover:bg-red-50 rounded-md transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Call Quick Banner if call is active and modal minimized */}
        {activeCall.status !== 'idle' && (
          <div className="bg-[#0C2340] text-white px-4 sm:px-6 py-2 flex items-center justify-between gap-4 text-xs border-b border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Phone className="w-3.5 h-3.5 text-[#FCD116] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {activeCall.status === 'ringing'
                  ? `Incoming audio call ringing from ${activeCall.colleague?.fullName}`
                  : activeCall.status === 'calling'
                    ? `Calling ${activeCall.colleague?.fullName} (WebRTC initializing)...`
                    : activeCall.status === 'connected'
                      ? `Connected (${activeCall.mode === 'loopback' ? 'Local Self-Test' : activeCall.colleague?.fullName}) · ${formatDuration(activeCall.elapsedSeconds)}${activeCall.screenSharing ? ' · Screen Sharing Active' : ''}`
                      : activeCall.status === 'failed'
                        ? `Call failed: ${activeCall.errorMessage ?? 'Unable to connect'}`
                        : `Call ended (${activeCall.colleague?.fullName ?? 'Desk'})`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCallCenterOpen(true)}
              className="px-3 py-1 bg-white text-[#0C2340] font-semibold rounded text-xs hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              Open Call Desk
            </button>
          </div>
        )}

        {/* Offline Banner */}
        {!isOnline && (
          <div className="bg-red-50 border-b border-red-200 px-4 sm:px-6 py-2 text-xs text-[#CE1126] flex items-center justify-between gap-4">
            <span>
              {supabaseConfigured ? (
                <>
                  <strong>Offline Mode:</strong> Network connection unavailable. Live Supabase sync
                  is paused until reconnected.
                </>
              ) : (
                <>
                  <strong>Offline Mode:</strong> Network connection unavailable. Changes remain in
                  local demonstration memory.
                </>
              )}
            </span>
            {simulatedOffline && (
              <button
                type="button"
                onClick={toggleSimulatedOffline}
                className="font-semibold underline whitespace-nowrap shrink-0"
              >
                Restore Online Status
              </button>
            )}
          </div>
        )}

        {workspaceError && (
          <div
            className="flex items-center justify-between gap-4 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 sm:px-6"
            role="alert"
          >
            <span>{workspaceError}</span>
            <button
              type="button"
              onClick={() => void refreshWorkspace()}
              className="shrink-0 font-semibold underline"
            >
              Retry sync
            </button>
          </div>
        )}

        {/* Live In-App Notification Banner (controlled by staff preferences) */}
        {latestToastNotification && (
          <div
            className="bg-blue-50 border-b border-blue-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4 text-xs"
            role="status"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[#0C2340] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <span className="font-semibold text-[#0C2340]">
                  {latestToastNotification.title}
                </span>
                <span className="text-slate-700 ml-2 truncate">
                  {latestToastNotification.message}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {latestToastNotification.requestId && (
                <button
                  type="button"
                  onClick={() => {
                    const reqId = latestToastNotification.requestId!;
                    void markNotificationRead(latestToastNotification.id);
                    dismissToastNotification();
                    navigate(`/requests/${reqId}`);
                  }}
                  className="px-2.5 py-1 bg-[#0C2340] text-white font-semibold rounded text-[11px] hover:bg-[#143661] whitespace-nowrap"
                >
                  Open Request
                </button>
              )}
              <button
                type="button"
                onClick={dismissToastNotification}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
                aria-label="Dismiss alert"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-none w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Drawers & Modals */}
      <StaffDirectoryDrawer />
      <AudioCallPanel />
      {activeCall.status === 'ringing' &&
        activeCall.direction === 'Incoming' &&
        activeCall.colleague && (
          <div
            className="fixed right-4 top-16 z-[60] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
            role="alert"
            aria-live="assertive"
          >
            <div className="flex items-center gap-3 border-l-4 border-[#FCD116] px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0C2340] text-white">
                <PhoneIncoming className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#0C2340]">Incoming voice call</p>
                <p className="truncate text-xs text-slate-600">
                  From {activeCall.colleague.fullName}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2">
              <button
                type="button"
                onClick={rejectIncomingCall}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
                Decline
              </button>
              <button
                type="button"
                onClick={() => void acceptIncomingCall()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0C2340] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#143661]"
              >
                <PhoneIncoming className="h-3.5 w-3.5" aria-hidden="true" />
                Answer
              </button>
            </div>
          </div>
        )}
    </div>
  );
};
