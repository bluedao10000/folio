import type { ExplorationCompanionSignal } from './types'

export interface ExplorationTurnLike {
  id: string
  status: string
}

export interface ExplorationSignalTicket {
  conversationId: string
  seq: number
  questionId: string
}

export interface ExplorationSignalInput {
  conversationId: string
  turns: readonly ExplorationTurnLike[]
  hasAttempt: boolean
  busy: boolean
  hasError: boolean
  creditsExhausted: boolean
  trialExhausted: boolean
  missingSession: boolean
  offline?: boolean
}

const DEFAULT_READING_COOLDOWN_MS = 7500

/**
 * Lightweight, text-blind adapter for Exploration (character detail page).
 * Observes ONLY discrete lifecycle status for locally initiated send tickets.
 * Never reads question/answer prose, never invents roleplay mood/cue, and guarantees:
 * - At most ONE `completed` signal per local send `seq` (immediate mutate or streamed)
 * - ZERO completion reactions on restored history snapshots
 * - ZERO celebration on failure, interruption, offline, quota, or retry states
 * - Automatic invalidation on account/character/session switch or component remount
 */
export class ExplorationSignalAdapter {
  private conversationId = ''
  private seqCounter = 0
  private activeTicket: ExplorationSignalTicket | null = null
  private completedSeqs = new Set<number>()
  private lastSignal: ExplorationCompanionSignal = {
    kind: 'idle',
    seq: 0,
    readingCooldownMs: 0,
  }

  private resetForConversation(conversationId: string): void {
    this.conversationId = conversationId
    this.activeTicket = null
    this.completedSeqs.clear()
    this.lastSignal = {
      kind: 'idle',
      seq: this.seqCounter,
      readingCooldownMs: 0,
    }
  }

  /**
   * Call strictly after `sendQuestion` passes its guards and creates `question.id`.
   * Re-sending/retrying allocates a brand-new `seq` so retries deduplicate cleanly
   * while stale snapshots from older turns can never re-trigger.
   */
  noteLocalSend(conversationId: string, questionId: string): ExplorationSignalTicket {
    if (!conversationId) {
      return { conversationId: '', seq: 0, questionId }
    }
    if (conversationId !== this.conversationId) {
      this.resetForConversation(conversationId)
    }
    this.seqCounter += 1
    const ticket: ExplorationSignalTicket = {
      conversationId,
      seq: this.seqCounter,
      questionId,
    }
    this.activeTicket = ticket
    this.lastSignal = {
      kind: 'waiting',
      seq: ticket.seq,
      readingCooldownMs: 0,
    }
    return ticket
  }

  /** Clear any active ticket (e.g. session switch, edit after error, or remount). */
  clearActiveTicket(): void {
    this.activeTicket = null
    this.lastSignal = {
      kind: 'idle',
      seq: this.seqCounter,
      readingCooldownMs: 0,
    }
  }

  /**
   * Evaluates current host state and returns the discrete companion signal.
   * Safe to call on every render or state transition; idempotent per ticket `seq`.
   */
  observe(input: ExplorationSignalInput): ExplorationCompanionSignal {
    if (!input.conversationId) {
      if (this.conversationId !== '') this.resetForConversation('')
      return this.lastSignal
    }

    if (input.conversationId !== this.conversationId) {
      // Establish silent baseline for new/switched/restored conversation (no historical replay!)
      this.resetForConversation(input.conversationId)
    }

    const suppressedByHost =
      input.hasError ||
      input.creditsExhausted ||
      input.trialExhausted ||
      input.missingSession ||
      Boolean(input.offline)

    if (suppressedByHost) {
      // Clear pending local ticket on terminal/retry error so later stale reads never celebrate.
      if (this.activeTicket && !input.busy) {
        this.activeTicket = null
      }
      this.lastSignal = {
        kind: 'suppressed',
        seq: this.seqCounter,
        readingCooldownMs: 0,
      }
      return this.lastSignal
    }

    const ticket = this.activeTicket
    if (!ticket) {
      // Any running turn without a local ticket (e.g. restored mid-stream) stays quiet waiting,
      // never celebrating on completion because we did not initiate it locally.
      const anyRunning = input.hasAttempt || input.turns.some(t => t.status === 'running')
      this.lastSignal = {
        kind: anyRunning ? 'waiting' : 'idle',
        seq: this.seqCounter,
        readingCooldownMs: 0,
      }
      return this.lastSignal
    }

    // Look up the exact turn matching our local ticket's questionId in the current session.
    const matched = input.turns.find(t => t.id === ticket.questionId)
    if (!matched) {
      // Still sending / waiting for initial turn snapshot (or attempt cleared just before turn arrived).
      if (input.hasAttempt || input.busy) {
        this.lastSignal = {
          kind: 'waiting',
          seq: ticket.seq,
          readingCooldownMs: 0,
        }
        return this.lastSignal
      }
      // Attempt was edited/abandoned before any server turn appeared -> drop ticket cleanly.
      this.activeTicket = null
      this.lastSignal = {
        kind: 'idle',
        seq: ticket.seq,
        readingCooldownMs: 0,
      }
      return this.lastSignal
    }

    if (matched.status === 'running') {
      this.lastSignal = {
        kind: 'waiting',
        seq: ticket.seq,
        readingCooldownMs: 0,
      }
      return this.lastSignal
    }

    if (matched.status === 'completed') {
      // Emit completion ONCE for this send seq; clear ticket immediately so subsequent snapshots stay idle.
      this.activeTicket = null
      if (!this.completedSeqs.has(ticket.seq)) {
        this.completedSeqs.add(ticket.seq)
        this.lastSignal = {
          kind: 'completed',
          seq: ticket.seq,
          readingCooldownMs: DEFAULT_READING_COOLDOWN_MS,
        }
        return this.lastSignal
      }
      this.lastSignal = {
        kind: 'idle',
        seq: ticket.seq,
        readingCooldownMs: 0,
      }
      return this.lastSignal
    }

    // `failed`, `interrupted`, or any non-completed terminal status -> suppress, zero celebration.
    this.activeTicket = null
    this.lastSignal = {
      kind: 'suppressed',
      seq: ticket.seq,
      readingCooldownMs: 0,
    }
    return this.lastSignal
  }

  getActiveTicket(): ExplorationSignalTicket | null {
    return this.activeTicket
  }
}
