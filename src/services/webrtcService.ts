import type { MicrophoneStatus } from '../types';

/**
 * Browser WebRTC Audio & Screen-Sharing Engine
 *
 * - Audio-only peer calling (video camera is never requested).
 * - Uses navigator.mediaDevices.getUserMedia({ audio: true, video: false }).
 * - Uses navigator.mediaDevices.getDisplayMedia({ video: { cursor: 'always' }, audio: false })
 *   for screen sharing during an active call.
 * - Never records audio streams or screen shares (no MediaRecorder usage).
 * - Only reports 'connected' when RTCPeerConnection actually transitions to 'connected'.
 */

export function getDefaultRtcConfiguration(): RTCConfiguration {
  return {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  };
}

export function mapMediaDeviceError(
  err: unknown,
  kind: 'microphone' | 'screen'
): { micStatus?: MicrophoneStatus; message: string } {
  const name = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');

  if (kind === 'microphone') {
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        micStatus: 'denied',
        message:
          'Microphone permission denied. Allow microphone access in your browser site settings to place or answer audio calls.',
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        micStatus: 'not-found',
        message:
          'No microphone detected on this workstation. Connect an audio input device and try again.',
      };
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return {
        micStatus: 'error',
        message:
          'Microphone is currently busy or unavailable because another application is using it.',
      };
    }
    return {
      micStatus: 'error',
      message: rawMsg
        ? `Microphone initialization failed: ${rawMsg}`
        : 'Unable to access microphone.',
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      message:
        'Screen sharing permission denied or cancelled by the user.',
    };
  }
  if (name === 'AbortError') {
    return {
      message: 'Screen sharing selection was cancelled before starting.',
    };
  }
  if (name === 'NotSupportedError') {
    return {
      message: 'Screen sharing (getDisplayMedia) is not supported in this browser.',
    };
  }
  return {
    message: rawMsg
      ? `Unable to start screen sharing: ${rawMsg}`
      : 'Screen sharing failed to initialize.',
  };
}

export async function acquireMicrophoneStream(): Promise<
  | { ok: true; stream: MediaStream }
  | { ok: false; micStatus: MicrophoneStatus; error: string }
> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return {
      ok: false,
      micStatus: 'error',
      error:
        'Browser microphone API (getUserMedia) is unavailable in this environment (HTTPS or localhost required).',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    return { ok: true, stream };
  } catch (err) {
    const mapped = mapMediaDeviceError(err, 'microphone');
    return {
      ok: false,
      micStatus: mapped.micStatus ?? 'error',
      error: mapped.message,
    };
  }
}

export async function acquireScreenShareStream(): Promise<
  { ok: true; stream: MediaStream } | { ok: false; error: string }
> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== 'function'
  ) {
    return {
      ok: false,
      error: 'Screen capture API (getDisplayMedia) is unavailable in this browser context.',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    return { ok: true, stream };
  } catch (err) {
    const mapped = mapMediaDeviceError(err, 'screen');
    return { ok: false, error: mapped.message };
  }
}

export interface WebRTCSessionCallbacks {
  onConnectionStateChange?: (state: RTCPeerConnectionState) => void;
  onRemoteStream?: (stream: MediaStream) => void;
  onRemoteVideoStream?: (stream: MediaStream | null) => void;
  onIceCandidate?: (candidate: RTCIceCandidateInit) => void;
  onNetworkInterruption?: (message: string) => void;
  onConnectionFailure?: (message: string) => void;
}

export class WebRTCAudioSession {
  readonly pc: RTCPeerConnection;
  readonly localAudioStream: MediaStream;
  private screenSender: RTCRtpSender | null = null;
  private screenStream: MediaStream | null = null;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private closed = false;

  constructor(
    localAudioStream: MediaStream,
    private readonly callbacks: WebRTCSessionCallbacks = {},
    config: RTCConfiguration = getDefaultRtcConfiguration()
  ) {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('WebRTC RTCPeerConnection is not supported in this browser.');
    }

    this.localAudioStream = localAudioStream;
    this.pc = new RTCPeerConnection(config);

    // Attach audio tracks only (no camera video)
    for (const track of localAudioStream.getAudioTracks()) {
      this.pc.addTrack(track, localAudioStream);
    }

    this.pc.ontrack = (event) => {
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      if (event.track.kind === 'video') {
        this.callbacks.onRemoteVideoStream?.(remoteStream);
        event.track.addEventListener('ended', () => this.callbacks.onRemoteVideoStream?.(null), { once: true });
      } else {
        this.callbacks.onRemoteStream?.(remoteStream);
      }
    };

    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.onIceCandidate?.(event.candidate.toJSON());
      }
    };

    this.pc.onconnectionstatechange = () => {
      const state = this.pc.connectionState;
      this.callbacks.onConnectionStateChange?.(state);
      if (state === 'failed') {
        this.callbacks.onConnectionFailure?.(
          'WebRTC peer connection failed. Check workstation firewall or ICE/STUN network reachability.'
        );
      } else if (state === 'disconnected') {
        this.callbacks.onNetworkInterruption?.(
          'Network interruption detected. Attempting to recover peer audio connection.'
        );
      }
    };
  }

  private async flushPendingIceCandidates(): Promise<void> {
    if (this.closed || !this.pc.remoteDescription) return;
    const queued = this.pendingIceCandidates;
    this.pendingIceCandidates = [];
    for (const candidate of queued) {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    }
  }

  setMuted(muted: boolean): void {
    for (const track of this.localAudioStream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    const offer = await this.pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async acceptOfferAndCreateAnswer(
    offer: RTCSessionDescriptionInit
  ): Promise<RTCSessionDescriptionInit> {
    await this.pc.setRemoteDescription(new RTCSessionDescription(offer));
    await this.flushPendingIceCandidates();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer;
  }

  async applyAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    await this.pc.setRemoteDescription(new RTCSessionDescription(answer));
    await this.flushPendingIceCandidates();
  }

  async createRenegotiationOffer(): Promise<RTCSessionDescriptionInit> {
    if (this.pc.signalingState !== 'stable') {
      throw new Error('The call is still negotiating. Wait a moment and try sharing again.');
    }
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async acceptRenegotiationOffer(offer: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
    await this.pc.setRemoteDescription(new RTCSessionDescription(offer));
    await this.flushPendingIceCandidates();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer;
  }

  async applyRenegotiationAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    await this.applyAnswer(answer);
  }

  async acceptAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    await this.applyAnswer(answer);
  }

  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (this.closed) return;
    if (!this.pc.remoteDescription) {
      this.pendingIceCandidates.push(candidate);
      return;
    }
    await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
  }

  attachScreenStream(stream: MediaStream): void {
    this.detachScreenStream();
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return;
    this.screenStream = stream;
    this.screenSender = this.pc.addTrack(videoTrack, stream);
  }

  detachScreenStream(): void {
    if (this.screenSender) {
      try {
        this.pc.removeTrack(this.screenSender);
      } catch {
        // Ignore if peer connection already closed
      }
      this.screenSender = null;
    }
    if (this.screenStream) {
      for (const track of this.screenStream.getTracks()) {
        track.stop();
      }
      this.screenStream = null;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.detachScreenStream();
    for (const track of this.localAudioStream.getTracks()) {
      track.stop();
    }
    try {
      this.pc.close();
    } catch {
      // Ignore already closed
    }
  }
}

/**
 * Real single-workstation WebRTC loopback diagnostic:
 * Connects two genuine RTCPeerConnection instances in memory via SDP offer/answer
 * and ICE candidates so hardware microphone, mute/unmute, and RTCRtpSender screen
 * sharing can be verified end-to-end without faking a colleague connection.
 */
export async function startWebRTCLoopbackPair(
  localAudioStream: MediaStream,
  callbacks: WebRTCSessionCallbacks
): Promise<{
  callerSession: WebRTCAudioSession;
  closeAll: () => void;
}> {
  const config = getDefaultRtcConfiguration();
  const remotePeer = new RTCPeerConnection(config);

  const callerSession = new WebRTCAudioSession(
    localAudioStream,
    {
      ...callbacks,
      onIceCandidate: async (candidate) => {
        try {
          await remotePeer.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore late ICE candidates after close
        }
      },
    },
    config
  );

  remotePeer.onicecandidate = async (event) => {
    if (event.candidate) {
      try {
        await callerSession.addIceCandidate(event.candidate.toJSON());
      } catch {
        // Ignore late ICE candidates after close
      }
    }
  };

  remotePeer.ontrack = (event) => {
    const [stream] = event.streams;
    if (stream) {
      callbacks.onRemoteStream?.(stream);
    }
  };

  const offer = await callerSession.createOffer();
  await remotePeer.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await remotePeer.createAnswer();
  await remotePeer.setLocalDescription(answer);
  await callerSession.applyAnswer(answer);

  return {
    callerSession,
    closeAll: () => {
      callerSession.close();
      try {
        remotePeer.close();
      } catch {
        // Ignore already closed
      }
    },
  };
}
