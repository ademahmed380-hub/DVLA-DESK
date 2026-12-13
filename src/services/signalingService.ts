import type { RealtimeChannel } from '@supabase/supabase-js';
import { SUPABASE_CONFIGURED, getSupabaseClient } from '../lib/supabaseClient';
import type { SignalingStatus } from '../types';

/**
 * WebRTC Call Signaling Service
 *
 * - When `SUPABASE_CONFIGURED` is true, connects to authenticated Supabase Realtime
 *   Broadcast channel `dvla-desk-calls:dome-ultra` for multi-user SDP & ICE signaling.
 * - When `SUPABASE_CONFIGURED` is false, honestly reports `'not-configured'` and
 *   never uses localStorage as a fake signaling backend.
 */

export type SignalingEvent =
  | {
      type: 'call-invite';
      callId: string;
      fromStaffId: string;
      fromStaffName: string;
      toStaffId: string;
      relatedRequestRef?: string;
      sdpOffer: RTCSessionDescriptionInit;
      sentAt: string;
    }
  | {
      type: 'call-ringing';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
    }
  | {
      type: 'call-accept';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
      sdpAnswer: RTCSessionDescriptionInit;
    }
  | {
      type: 'call-reject';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
      reason?: string;
    }
  | {
      type: 'call-end';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
    }
  | {
      type: 'webrtc-ice-candidate';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
      candidate: RTCIceCandidateInit;
    }
  | {
      type: 'screen-share-state';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
      sharing: boolean;
    }
  | {
      type: 'screen-share-offer';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
      sdpOffer: RTCSessionDescriptionInit;
    }
  | {
      type: 'screen-share-answer';
      callId: string;
      fromStaffId: string;
      toStaffId: string;
      sdpAnswer: RTCSessionDescriptionInit;
    };

export type SignalingListener = (event: SignalingEvent) => void;

export interface CallSignalingService {
  readonly providerName: string;
  readonly status: SignalingStatus;
  readonly statusMessage: string;
  connect(staffId: string): Promise<{ ok: boolean; error?: string }>;
  disconnect(): void;
  sendSignal(event: SignalingEvent): Promise<{ ok: boolean; error?: string }>;
  subscribe(listener: SignalingListener): () => void;
}

const CALL_SIGNAL_CHANNEL = 'dvla-desk-calls:dome-ultra';

export class SupabaseRealtimeSignalingAdapter implements CallSignalingService {
  readonly providerName = SUPABASE_CONFIGURED
    ? 'Supabase Realtime Broadcast'
    : 'Supabase Realtime Broadcast (Not Configured)';
  private listeners = new Set<SignalingListener>();
  private _status: SignalingStatus = 'not-configured';
  private channel: RealtimeChannel | null = null;
  private connectedStaffId: string | null = null;

  get status(): SignalingStatus {
    return this._status;
  }

  get statusMessage(): string {
    if (SUPABASE_CONFIGURED) {
      return this._status === 'ready'
        ? 'Connected to Supabase Realtime Broadcast channel "dvla-desk-calls:dome-ultra".'
        : 'Supabase Realtime ready to connect upon staff sign-in.';
    }
    return 'Real-time signaling server not configured. Configure Supabase credentials (VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY) to place live multi-device audio calls.';
  }

  async connect(staffId: string): Promise<{ ok: boolean; error?: string }> {
    if (!staffId) {
      this._status = 'error';
      return { ok: false, error: 'Authenticated staff ID required for call signaling.' };
    }

    const client = getSupabaseClient();
    if (!SUPABASE_CONFIGURED || !client) {
      this._status = 'not-configured';
      return { ok: false, error: this.statusMessage };
    }

    if (this.channel && this.connectedStaffId === staffId && this._status === 'ready') {
      return { ok: true };
    }

    if (this.channel) {
      await client.removeChannel(this.channel);
      this.channel = null;
    }

    this._status = 'connecting';
    this.connectedStaffId = staffId;

    return new Promise((resolve) => {
      const ch = client.channel(CALL_SIGNAL_CHANNEL, {
        config: { broadcast: { self: false } },
      });

      ch.on('broadcast', { event: 'signal' }, (payload) => {
        const event = payload.payload as SignalingEvent | undefined;
        if (!event || !this.connectedStaffId) return;
        if (event.toStaffId !== this.connectedStaffId) return;
        this.listeners.forEach((listener) => listener(event));
      });

      this.channel = ch;
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this._status = 'ready';
          resolve({ ok: true });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this._status = 'error';
          resolve({
            ok: false,
            error: `Supabase Realtime signaling failed with status: ${status}`,
          });
        }
      });
    });
  }

  disconnect(): void {
    const client = getSupabaseClient();
    if (client && this.channel) {
      void client.removeChannel(this.channel);
    }
    this.channel = null;
    this.connectedStaffId = null;
    this.listeners.clear();
    this._status = SUPABASE_CONFIGURED ? 'not-configured' : 'not-configured';
  }

  async sendSignal(event: SignalingEvent): Promise<{ ok: boolean; error?: string }> {
    if (!SUPABASE_CONFIGURED || !this.channel || this._status !== 'ready') {
      return {
        ok: false,
        error:
          'Signaling backend unavailable: multi-user WebRTC SDP/ICE exchange requires an active Supabase Realtime connection.',
      };
    }

    const result = await this.channel.send({
      type: 'broadcast',
      event: 'signal',
      payload: event,
    });

    if (result !== 'ok') {
      return {
        ok: false,
        error: `Failed to send signaling event via Supabase Realtime (${result}).`,
      };
    }

    return { ok: true };
  }

  subscribe(listener: SignalingListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export function createCallSignalingService(): CallSignalingService {
  return new SupabaseRealtimeSignalingAdapter();
}
