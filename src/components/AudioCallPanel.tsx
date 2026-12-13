import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  History,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Minimize2,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Radio,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CallLifecycleStatus, MicrophoneStatus, StaffMember } from '../types';
import { StaffAvatar } from './StaffAvatar';
import { formatDateOnly, formatDuration, formatTimeOnly } from './StatusIndicator';

const ScreenShareParticipantTile: React.FC<{ colleague: StaffMember }> = ({ colleague }) => (
  <div
    className="absolute bottom-3 left-3 z-10 flex max-w-[min(18rem,calc(100%-1.5rem))] items-center gap-3 rounded-xl border border-white/20 bg-[#064b2c]/95 p-3 text-white shadow-xl backdrop-blur-sm"
    role="group"
    aria-label={`In call with ${colleague.fullName}`}
  >
    <div className="rounded-lg ring-2 ring-[#FCD116]">
      <StaffAvatar
        name={colleague.fullName}
        color={colleague.avatarColor}
        avatarUrl={colleague.avatarUrl}
        size="lg"
      />
    </div>
    <div className="min-w-0">
      <p className="truncate text-sm font-semibold">{colleague.fullName}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-200">
        <PhoneCall className="h-3 w-3 shrink-0 text-[#FCD116]" aria-hidden="true" />
        Audio call connected
      </p>
    </div>
  </div>
);

function getLifecycleLabel(status: CallLifecycleStatus, mode: 'peer' | 'loopback'): string {
  const suffix = mode === 'loopback' ? ' (Local WebRTC Self-Test)' : '';
  switch (status) {
    case 'idle':
      return 'Idle';
    case 'calling':
      return `Calling${suffix}`;
    case 'ringing':
      return 'Ringing (Incoming)';
    case 'connected':
      return `Connected${suffix}`;
    case 'ended':
      return 'Ended';
    case 'failed':
      return 'Failed';
  }
}

function getLifecycleBadgeClass(status: CallLifecycleStatus): string {
  switch (status) {
    case 'connected':
      return 'bg-emerald-50 text-[#006B3F] border-emerald-200';
    case 'calling':
    case 'ringing':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'failed':
      return 'bg-red-50 text-[#CE1126] border-red-200';
    case 'ended':
    case 'idle':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function getMicStatusLabel(micStatus: MicrophoneStatus): {
  label: string;
  toneClass: string;
  isMutedOrOff: boolean;
} {
  switch (micStatus) {
    case 'active':
      return {
        label: 'Mic Active',
        toneClass: 'text-[#006B3F] bg-emerald-50 border-emerald-200',
        isMutedOrOff: false,
      };
    case 'muted':
      return {
        label: 'Mic Muted',
        toneClass: 'text-amber-900 bg-amber-50 border-amber-200',
        isMutedOrOff: true,
      };
    case 'requesting':
      return {
        label: 'Requesting Mic...',
        toneClass: 'text-slate-700 bg-slate-100 border-slate-200',
        isMutedOrOff: false,
      };
    case 'denied':
      return {
        label: 'Mic Permission Denied',
        toneClass: 'text-[#CE1126] bg-red-50 border-red-200',
        isMutedOrOff: true,
      };
    case 'not-found':
      return {
        label: 'No Microphone Detected',
        toneClass: 'text-[#CE1126] bg-red-50 border-red-200',
        isMutedOrOff: true,
      };
    case 'error':
      return {
        label: 'Mic Unavailable',
        toneClass: 'text-[#CE1126] bg-red-50 border-red-200',
        isMutedOrOff: true,
      };
    case 'idle':
    default:
      return {
        label: 'Mic Standby',
        toneClass: 'text-slate-600 bg-slate-100 border-slate-200',
        isMutedOrOff: true,
      };
  }
}

export const AudioCallPanel: React.FC = () => {
  const {
    currentUser,
    supabaseConfigured,
    isCallCenterOpen,
    setCallCenterOpen,
    activeCall,
    callHistory,
    screenStream,
    remoteScreenStream,
    remoteAudioStream,
    startOutgoingCall,
    simulateIncomingCall,
    acceptIncomingCall,
    rejectIncomingCall,
    toggleMuteCall,
    endActiveCall,
    dismissCallSummary,
    startWebRTCLoopbackTest,
    startScreenShare,
    stopScreenShare,
  } = useApp();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteScreenPreviewRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [remoteScreenFullscreen, setRemoteScreenFullscreen] = useState(false);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = screenStream;
    }
  }, [screenStream]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteScreenStream;
    }
  }, [remoteScreenStream]);

  useEffect(() => {
    const syncFullscreenState = () => {
      setRemoteScreenFullscreen(document.fullscreenElement === remoteScreenPreviewRef.current);
    };
    document.addEventListener('fullscreenchange', syncFullscreenState);
    return () => document.removeEventListener('fullscreenchange', syncFullscreenState);
  }, []);

  const toggleRemoteScreenFullscreen = async () => {
    const preview = remoteScreenPreviewRef.current;
    if (!preview) return;
    try {
      if (document.fullscreenElement === preview) {
        await document.exitFullscreen();
      } else {
        await preview.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy; the inline preview remains available.
    }
  };

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = remoteAudioStream;
    }
  }, [remoteAudioStream]);

  if (!isCallCenterOpen) return null;

  const micMeta = getMicStatusLabel(activeCall.micStatus);
  const isLiveOrPending =
    activeCall.status === 'calling' ||
    activeCall.status === 'ringing' ||
    activeCall.status === 'connected';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07182c]/65 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-call-panel-title"
    >
      {/* Hidden WebRTC remote audio output element (muted during single-workstation loopback to avoid feedback howl) */}
      <audio
        ref={audioRef}
        autoPlay
        playsInline
        muted={activeCall.mode === 'loopback'}
        className="hidden"
      />

      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/70 bg-white shadow-2xl shadow-slate-950/30">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#064b2c] via-[#08783e] to-[#078840] text-white flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="audio-call-panel-title" className="text-base font-semibold truncate">
              DVLA Desk Calls
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Authorized staff audio calls & screen sharing ·{' '}
              {activeCall.signalingStatus === 'ready'
                ? 'Ready to connect'
                : 'Connection unavailable'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCallCenterOpen(false)}
            className="p-2 rounded-xl text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Minimize communication panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Official Decision & Privacy Policy Banners */}
        <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 flex items-start gap-2.5 text-xs leading-relaxed text-amber-900 sm:px-6">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            <strong>Verification & Privacy Policy:</strong> A phone conversation is not an official
            verification decision. Audio calls and screen shares are never recorded. Sensitive
            customer information should only be shared with authorized Dome Ultra staff.
          </p>
        </div>

        {/* Active Screen-Sharing Indicator Strip */}
        {activeCall.screenSharing && (
          <div className="px-5 py-3 bg-[#08783e] text-white flex flex-wrap items-center justify-between gap-3 text-xs sm:px-6">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 shrink-0 text-[#FCD116]" aria-hidden="true" />
              <span className="font-semibold">
                Screen Sharing Active — Your selected screen, window, or tab is visible in this session.
              </span>
            </div>
            <button
              type="button"
              onClick={stopScreenShare}
              className="px-3 py-1 bg-white text-[#08783e] font-semibold rounded hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Stop Sharing
            </button>
          </div>
        )}

        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 sm:space-y-6">
          {/* Active / Incoming / Summary Call Stage */}
          {activeCall.status === 'idle' ? (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-50 p-5 shadow-sm sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-[#064b2c]">
                    Ready to call
                  </h3>
                  <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-600">
                    Select any colleague in the Staff Directory or Verification Details page to start
                    an audio-only WebRTC call. Multi-device colleague calls require a configured
                    Supabase Realtime signaling channel; you can test real WebRTC peer audio, mute,
                    and screen sharing on this workstation below.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => void startWebRTCLoopbackTest()}
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#08783e] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#006B3F]"
                >
                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Run WebRTC Hardware & Screen-Share Self-Test</span>
                </button>

                <button
                  type="button"
                  onClick={() => simulateIncomingCall()}
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-[#08783e] transition-colors hover:bg-green-50"
                >
                  <PhoneIncoming className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Preview Incoming Ring State (No Signaling)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-50 p-5 shadow-sm sm:p-6">
              {/* Top Call Header Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-4">
                  {activeCall.colleague && (
                    <div className="rounded-2xl bg-white p-1.5 shadow-sm ring-2 ring-[#FCD116]/60">
                      <StaffAvatar
                        name={activeCall.colleague.fullName}
                        color={activeCall.colleague.avatarColor}
                        avatarUrl={activeCall.colleague.avatarUrl}
                        size="lg"
                      />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${getLifecycleBadgeClass(
                          activeCall.status
                        )}`}
                      >
                        {getLifecycleLabel(activeCall.status, activeCall.mode)}
                      </span>
                      {activeCall.status !== 'ended' && (
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${micMeta.toneClass}`}>
                        {micMeta.isMutedOrOff ? (
                          <MicOff className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Mic className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{micMeta.label}</span>
                      </span>
                      )}
                    </div>

                    <h3 className="mt-2 truncate text-xl font-semibold tracking-tight text-[#064b2c]">
                      {activeCall.mode === 'loopback'
                        ? `${activeCall.colleague?.fullName ?? 'Workstation'} — Local Peer Test`
                        : activeCall.colleague?.fullName ?? 'Unknown Colleague'}
                    </h3>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {activeCall.colleague?.role} · {activeCall.colleague?.department}
                      {activeCall.relatedRequestRef && (
                        <>
                          {' '}
                          · Ref:{' '}
                        <span className="font-mono font-semibold text-[#08783e]">
                            {activeCall.relatedRequestRef}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Duration & WebRTC State */}
                <div className="shrink-0 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left shadow-sm sm:text-right">
                  <span className="block text-[11px] font-medium text-slate-500">Call duration</span>
                  <span className="font-mono text-xl font-semibold tabular-nums text-[#064b2c]">
                    {formatDuration(activeCall.elapsedSeconds)}
                  </span>
                </div>
              </div>

              {/* Error or Signaling Notice */}
              {activeCall.errorMessage && (
                <div
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-[#CE1126]"
                  role="alert"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{activeCall.errorMessage}</span>
                </div>
              )}

              {activeCall.endedReason && !activeCall.errorMessage && (
                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
                  {activeCall.endedReason}
                </div>
              )}

              {activeCall.signalingNotice && !activeCall.errorMessage && activeCall.status !== 'ended' && (
                <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                  {activeCall.signalingNotice}
                </div>
              )}

              {/* Sensitive Info Warning for Screen Sharing */}
              {activeCall.status === 'connected' && (
                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-md flex items-start gap-2 text-xs text-amber-900">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Screen Share Caution:</strong> Sensitive customer and vehicle records
                    should only be shared with authorized DVLA staff. Screen sharing is never
                    automatically recorded.
                  </span>
                </div>
              )}

              {/* Call Controls */}
              {activeCall.status === 'ringing' ? (
                <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    onClick={() => void acceptIncomingCall()}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" />
                    <span>Accept Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={rejectIncomingCall}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#CE1126] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#a80e1f]"
                  >
                    <PhoneOff className="w-4 h-4" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              ) : isLiveOrPending ? (
                <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    onClick={toggleMuteCall}
                    className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-5 py-3 text-sm font-medium shadow-sm transition-colors ${
                      activeCall.muted
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {activeCall.muted ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unmute Microphone</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Mute Microphone</span>
                      </>
                    )}
                  </button>

                  {!activeCall.screenSharing ? (
                    <button
                      type="button"
                      disabled={activeCall.status !== 'connected'}
                      onClick={() => void startScreenShare()}
                      title={
                        activeCall.status === 'connected'
                          ? 'Share your screen, window, or browser tab'
                          : 'Screen sharing becomes available once the WebRTC call is connected'
                      }
                      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-5 py-3 text-sm font-medium shadow-sm transition-colors ${
                        activeCall.status === 'connected'
                          ? 'bg-white text-[#0C2340] border-slate-300 hover:bg-slate-100'
                          : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Share Screen</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopScreenShare}
                      className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-amber-700 bg-amber-600 px-5 py-3 text-sm font-medium text-white shadow-sm transition-colors hover:bg-amber-700"
                    >
                      <MonitorOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Stop Sharing</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={endActiveCall}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#CE1126] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#a80e1f]"
                  >
                    <PhoneOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>End Call</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 pt-4">
                  {activeCall.mode === 'peer' &&
                    activeCall.colleague &&
                    activeCall.colleague.id !== currentUser?.id && (
                      <button
                        type="button"
                        onClick={() =>
                          void startOutgoingCall(
                            activeCall.colleague!,
                            activeCall.relatedRequestRef
                          )
                        }
                        className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#08783e] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#006B3F]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Retry Call</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => void startWebRTCLoopbackTest()}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-[#08783e] transition-colors hover:bg-green-50"
                  >
                    <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Run Local WebRTC Self-Test</span>
                  </button>

                  <button
                    type="button"
                    onClick={dismissCallSummary}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                  >
                    <span>Dismiss</span>
                  </button>
                </div>
              )}

              {activeCall.screenShareStatusMessage && !activeCall.screenSharing && (
                <div className="p-2.5 bg-white border border-slate-200 rounded text-xs text-slate-600">
                  {activeCall.screenShareStatusMessage}
                </div>
              )}

              {activeCall.screenShareError && (
                <div
                  className="p-3 bg-white border border-red-200 rounded text-xs text-[#CE1126]"
                  role="alert"
                >
                  {activeCall.screenShareError}
                </div>
              )}

              {/* Active Browser Screen Share Preview */}
              {activeCall.screenSharing && screenStream && (
                <div className="space-y-2 pt-3 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#08783e]">
                      Active Screen Share Feed (Transmitted over WebRTC · Not recorded)
                    </span>
                    <button
                      type="button"
                      onClick={stopScreenShare}
                      className="text-xs font-semibold text-[#CE1126] hover:underline whitespace-nowrap"
                    >
                      Stop Sharing
                    </button>
                  </div>
                  <div className="relative overflow-hidden rounded border border-slate-300 bg-slate-900">
                    <video
                      ref={videoRef}
                      autoPlay
                      muted
                      playsInline
                      className="w-full max-h-64 object-contain"
                    />
                    {activeCall.colleague && (
                      <ScreenShareParticipantTile colleague={activeCall.colleague} />
                    )}
                  </div>
                </div>
              )}

              {remoteScreenStream && (
                <div
                  ref={remoteScreenPreviewRef}
                  className={`space-y-2 pt-3 border-t border-slate-200 ${remoteScreenFullscreen ? 'h-screen w-screen border-0 bg-slate-950 p-4 flex flex-col' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold ${remoteScreenFullscreen ? 'text-white' : 'text-[#08783e]'}`}>
                      Screen shared by {activeCall.colleague?.fullName ?? 'your colleague'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void toggleRemoteScreenFullscreen()}
                      className="inline-flex items-center gap-2 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      aria-label={remoteScreenFullscreen ? 'Exit full screen' : 'View shared screen in full screen'}
                    >
                      {remoteScreenFullscreen ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
                      <span>{remoteScreenFullscreen ? 'Exit Full Screen' : 'View Full Screen'}</span>
                    </button>
                  </div>
                  <div
                    className={`relative overflow-hidden rounded border border-slate-300 bg-slate-900 ${remoteScreenFullscreen ? 'flex-1 min-h-0' : ''}`}
                  >
                    <video
                      ref={remoteVideoRef}
                      autoPlay
                      playsInline
                      className={`w-full object-contain ${remoteScreenFullscreen ? 'h-full max-h-none' : 'max-h-96'}`}
                    />
                    {activeCall.colleague && (
                      <ScreenShareParticipantTile colleague={activeCall.colleague} />
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Call History */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Call History
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">
                {supabaseConfigured
                  ? 'Persisted in Supabase calls table'
                  : 'Browser demo log (persisted locally)'}
              </span>
            </div>
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Caller</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Receiver</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Start Time</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                      Duration
                    </th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Call Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {callHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-3 text-center text-slate-500">
                        No calls logged yet.
                      </td>
                    </tr>
                  ) : (
                    callHistory.map((item) => {
                      const callerLabel =
                        item.callerName ??
                        (item.direction === 'Outgoing'
                          ? currentUser?.fullName ?? 'Desk Officer'
                          : item.colleagueName);
                      const receiverLabel =
                        item.receiverName ??
                        (item.direction === 'Outgoing'
                          ? item.colleagueName
                          : currentUser?.fullName ?? 'Desk Officer');
                      const startIso = item.startedAt ?? item.timestamp;

                      return (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900">{callerLabel}</div>
                            {item.relatedRequestRef && (
                              <div className="text-[11px] font-mono text-[#08783e]">
                                Ref: {item.relatedRequestRef}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">
                            <div className="font-medium">{receiverLabel}</div>
                            <div className="text-[11px] text-slate-500">
                              {item.colleagueDepartment}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap tabular-nums">
                            {formatDateOnly(startIso)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                            {formatTimeOnly(startIso)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatDuration(item.durationSeconds)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900 whitespace-nowrap">
                              {item.outcome}
                              {item.hadScreenShare ? ' · Screen shared' : ''}
                            </div>
                            {item.failureReason && (
                              <div className="text-[11px] text-[#CE1126] max-w-[200px] truncate" title={item.failureReason}>
                                {item.failureReason}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
