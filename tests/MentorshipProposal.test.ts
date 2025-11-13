// tests/MentorshipProposal.test.ts
import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { Cl, ClarityValue, uintCV, someCV, noneCV, tupleCV, stringAsciiCV, listCV, responseOkCV, responseErrorCV, principalCV } from "@stacks/transactions";
import { MockContract, type MockFunction } from "vitest";

interface Proposal {
  mentee: string;
  mentor: string;
  "duration-sessions": bigint;
  "reward-per-session": bigint;
  "total-reward": bigint;
  status: string;
  "created-at": bigint;
  "updated-at": bigint;
  "expiry-at": bigint;
  "session-count": bigint;
  "completed-sessions": bigint;
}

interface MockState {
  nextProposalId: bigint;
  maxProposalsPerUser: bigint;
  proposals: Map<bigint, Proposal>;
  userProposalCount: Map<string, bigint>;
}

class MentorshipProposalMock {
  state: MockState;
  blockHeight: bigint;
  caller: string;
  userRegistry: { isMentee: MockFunction; isMentor: MockFunction };
  governance: { getAdmin: MockFunction };

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextProposalId: 0n,
      maxProposalsPerUser: 100n,
      proposals: new Map(),
      userProposalCount: new Map(),
    };
    this.blockHeight = 1000n;
    this.caller = "ST1MENTEE";
    this.userRegistry = {
      isMentee: vi.fn(),
      isMentor: vi.fn(),
    };
    this.governance = {
      getAdmin: vi.fn(),
    };
  }

  private validateMentee(mentee: string): boolean {
    return this.userRegistry.isMentee(mentee);
  }

  private validateMentor(mentor: string): boolean {
    return this.userRegistry.isMentor(mentor);
  }

  private incrementProposalCount(user: string): void {
    const current = this.state.userProposalCount.get(user) ?? 0n;
    this.state.userProposalCount.set(user, current + 1n);
  }

  private decrementProposalCount(user: string): void {
    const current = this.state.userProposalCount.get(user) ?? 0n;
    if (current > 0n) {
      this.state.userProposalCount.set(user, current - 1n);
    }
  }

  private calculateTotalReward(duration: bigint, rewardPerSession: bigint): bigint {
    return duration * rewardPerSession;
  }

  createProposal(
    mentor: string,
    durationSessions: bigint,
    rewardPerSession: bigint
  ): { ok: boolean; value: bigint | number } {
    const currentCount = this.state.userProposalCount.get(this.caller) ?? 0n;
    if (currentCount >= this.state.maxProposalsPerUser) {
      return { ok: false, value: 311 /* ERR_MAX_PROPOSALS_REACHED */ };
    }
    if (!this.validateMentee(this.caller)) {
      return { ok: false, value: 301 /* ERR_NOT_MENTEE */ };
    }
    if (!this.validateMentor(mentor)) {
      return { ok: false, value: 302 /* ERR_NOT_MENTOR */ };
    }
    if (durationSessions <= 0n || durationSessions > 100n) {
      return { ok: false, value: 303 /* ERR_INVALID_DURATION */ };
    }
    if (rewardPerSession <= 0n) {
      return { ok: false, value: 304 /* ERR_INVALID_REWARD */ };
    }
    if (this.caller === mentor) {
      return { ok: false, value: 300 /* ERR_NOT_AUTHORIZED */ };
    }

    const proposalId = this.state.nextProposalId;
    const totalReward = this.calculateTotalReward(durationSessions, rewardPerSession);
    const expiry = this.blockHeight + 1440n;

    this.state.proposals.set(proposalId, {
      mentee: this.caller,
      mentor,
      "duration-sessions": durationSessions,
      "reward-per-session": rewardPerSession,
      "total-reward": totalReward,
      status: "pending",
      "created-at": this.blockHeight,
      "updated-at": this.blockHeight,
      "expiry-at": expiry,
      "session-count": 0n,
      "completed-sessions": 0n,
    });

    this.incrementProposalCount(this.caller);
    this.state.nextProposalId += 1n;
    return { ok: true, value: proposalId };
  }

  acceptProposal(id: bigint): { ok: boolean; value: boolean | number } {
    const proposal = this.state.proposals.get(id);
    if (!proposal) return { ok: false, value: 305 /* ERR_PROPOSAL_NOT_FOUND */ };
    if (proposal.mentor !== this.caller) return { ok: false, value: 300 };
    if (proposal.status !== "pending") return { ok: false, value: 306 };
    if (this.blockHeight > proposal["expiry-at"]) return { ok: false, value: 307 };

    this.state.proposals.set(id, {
      ...proposal,
      status: "accepted",
      "updated-at": this.blockHeight,
    });
    return { ok: true, value: true };
  }

  rejectProposal(id: bigint): { ok: boolean; value: boolean | number } {
    const proposal = this.state.proposals.get(id);
    if (!proposal) return { ok: false, value: 305 };
    if (proposal.mentor !== this.caller) return { ok: false, value: 300 };
    if (proposal.status !== "pending") return { ok: false, value: 306 };

    this.state.proposals.set(id, {
      ...proposal,
      status: "rejected",
      "updated-at": this.blockHeight,
    });
    this.decrementProposalCount(proposal.mentee);
    return { ok: true, value: true };
  }

  cancelProposal(id: bigint): { ok: boolean; value: boolean | number } {
    const proposal = this.state.proposals.get(id);
    if (!proposal) return { ok: false, value: 305 };
    if (proposal.mentee !== this.caller) return { ok: false, value: 300 };
    if (proposal.status !== "pending") return { ok: false, value: 306 };

    this.state.proposals.set(id, {
      ...proposal,
      status: "cancelled",
      "updated-at": this.blockHeight,
    });
    this.decrementProposalCount(this.caller);
    return { ok: true, value: true };
  }

  markSessionCompleted(id: bigint): { ok: boolean; value: bigint | number } {
    const proposal = this.state.proposals.get(id);
    if (!proposal) return { ok: false, value: 305 };
    const isParticipant = this.caller === proposal.mentee || this.caller === proposal.mentor;
    if (!isParticipant) return { ok: false, value: 300 };
    if (proposal.status !== "accepted") return { ok: false, value: 306 };
    if (proposal["completed-sessions"] >= proposal["duration-sessions"]) return { ok: false, value: 306 };

    const newCompleted = proposal["completed-sessions"] + 1n;
    const newStatus = newCompleted === proposal["duration-sessions"] ? "completed" : proposal.status;

    this.state.proposals.set(id, {
      ...proposal,
      "completed-sessions": newCompleted,
      "session-count": proposal["session-count"] + 1n,
      "updated-at": this.blockHeight,
      status: newStatus,
    });

    return { ok: true, value: newCompleted };
  }

  getProposal(id: bigint): Proposal | null {
    return this.state.proposals.get(id) ?? null;
  }

  getProposalCountForUser(user: string): bigint {
    return this.state.userProposalCount.get(user) ?? 0n;
  }

  setMaxProposalsPerUser(newMax: bigint): { ok: boolean; value: boolean | number } {
    if (this.governance.getAdmin() !== this.caller) {
      return { ok: false, value: 300 };
    }
    if (newMax <= 0n) {
      return { ok: false, value: 113 };
    }
    this.state.maxProposalsPerUser = newMax;
    return { ok: true, value: true };
  }
}

describe("MentorshipProposal", () => {
  let mock: MentorshipProposalMock;

  beforeEach(() => {
    mock = new MentorshipProposalMock();
    mock.reset();
    mock.userRegistry.isMentee.mockReturnValue(true);
    mock.userRegistry.isMentor.mockReturnValue(true);
    mock.governance.getAdmin.mockReturnValue("ST1ADMIN");
  });

  it("creates a proposal successfully", () => {
    const result = mock.createProposal("ST1MENTOR", 5n, 100n);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0n);

    const proposal = mock.getProposal(0n);
    expect(proposal).not.toBeNull();
    expect(proposal?.mentee).toBe("ST1MENTEE");
    expect(proposal?.mentor).toBe("ST1MENTOR");
    expect(proposal?.["duration-sessions"]).toBe(5n);
    expect(proposal?.["reward-per-session"]).toBe(100n);
    expect(proposal?.["total-reward"]).toBe(500n);
    expect(proposal?.status).toBe("pending");
    expect(proposal?.["expiry-at"]).toBe(2440n);
    expect(mock.getProposalCountForUser("ST1MENTEE")).toBe(1n);
  });

  it("rejects creation with invalid duration", () => {
    const result1 = mock.createProposal("ST1MENTOR", 0n, 100n);
    expect(result1.ok).toBe(false);
    expect(result1.value).toBe(303);

    const result2 = mock.createProposal("ST1MENTOR", 101n, 100n);
    expect(result2.ok).toBe(false);
    expect(result2.value).toBe(303);
  });

  it("rejects creation with invalid reward", () => {
    const result = mock.createProposal("ST1MENTOR", 5n, 0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(304);
  });

  it("rejects creation by non-mentee", () => {
    mock.userRegistry.isMentee.mockReturnValue(false);
    const result = mock.createProposal("ST1MENTOR", 5n, 100n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(301);
  });

  it("rejects creation for non-mentor", () => {
    mock.userRegistry.isMentor.mockReturnValue(false);
    const result = mock.createProposal("ST1MENTOR", 5n, 100n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(302);
  });

  it("rejects self-proposal", () => {
    const result = mock.createProposal("ST1MENTEE", 5n, 100n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(300);
  });

  it("enforces max proposals per user", () => {
    mock.state.maxProposalsPerUser = 1n;
    mock.createProposal("ST1MENTOR", 5n, 100n);
    const result = mock.createProposal("ST2MENTOR", 3n, 200n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(311);
  });

  it("accepts a pending proposal", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    mock.caller = "ST1MENTOR";
    const result = mock.acceptProposal(0n);
    expect(result.ok).toBe(true);

    const proposal = mock.getProposal(0n);
    expect(proposal?.status).toBe("accepted");
  });

  it("rejects acceptance by non-mentor", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    mock.caller = "ST2OTHER";
    const result = mock.acceptProposal(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(300);
  });

  it("rejects acceptance of non-pending proposal", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    mock.caller = "ST1MENTOR";
    mock.acceptProposal(0n);
    const result = mock.acceptProposal(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(306);
  });

  it("rejects expired proposal acceptance", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    mock.blockHeight = 3000n;
    mock.caller = "ST1MENTOR";
    const result = mock.acceptProposal(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(307);
  });

  it("rejects a proposal", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    mock.caller = "ST1MENTOR";
    const result = mock.rejectProposal(0n);
    expect(result.ok).toBe(true);

    const proposal = mock.getProposal(0n);
    expect(proposal?.status).toBe("rejected");
    expect(mock.getProposalCountForUser("ST1MENTEE")).toBe(0n);
  });

  it("cancels a proposal", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    const result = mock.cancelProposal(0n);
    expect(result.ok).toBe(true);

    const proposal = mock.getProposal(0n);
    expect(proposal?.status).toBe("cancelled");
    expect(mock.getProposalCountForUser("ST1MENTEE")).toBe(0n);
  });

  it("marks session completed", () => {
    mock.createProposal("ST1MENTOR", 3n, 100n);
    mock.caller = "ST1MENTOR";
    mock.acceptProposal(0n);
    mock.caller = "ST1MENTEE";

    const result1 = mock.markSessionCompleted(0n);
    expect(result1.ok).toBe(true);
    expect(result1.value).toBe(1n);

    const result2 = mock.markSessionCompleted(0n);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(2n);

    const result3 = mock.markSessionCompleted(0n);
    expect(result3.ok).toBe(true);
    expect(result3.value).toBe(3n);

    const proposal = mock.getProposal(0n);
    expect(proposal?.status).toBe("completed");
    expect(proposal?.["completed-sessions"]).toBe(3n);
  });

  it("rejects session completion by non-participant", () => {
    mock.createProposal("ST1MENTOR", 3n, 100n);
    mock.caller = "ST1MENTOR";
    mock.acceptProposal(0n);
    mock.caller = "ST2OTHER";
    const result = mock.markSessionCompleted(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(300);
  });

  it("rejects session completion if not accepted", () => {
    mock.createProposal("ST1MENTOR", 3n, 100n);
    mock.caller = "ST1MENTEE";
    const result = mock.markSessionCompleted(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(306);
  });

  it("rejects over-completion", () => {
    mock.createProposal("ST1MENTOR", 1n, 100n);
    mock.caller = "ST1MENTOR";
    mock.acceptProposal(0n);
    mock.caller = "ST1MENTEE";
    mock.markSessionCompleted(0n);
    const result = mock.markSessionCompleted(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(306);
  });

  it("admin can update max proposals per user", () => {
    mock.caller = "ST1ADMIN";
    const result = mock.setMaxProposalsPerUser(50n);
    expect(result.ok).toBe(true);
    expect(mock.state.maxProposalsPerUser).toBe(50n);
  });

  it("non-admin cannot update max proposals", () => {
    const result = mock.setMaxProposalsPerUser(50n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(300);
  });

  it("rejects invalid max proposals value", () => {
    mock.caller = "ST1ADMIN";
    const result = mock.setMaxProposalsPerUser(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(113);
  });

  it("correctly calculates total reward", () => {
    mock.createProposal("ST1MENTOR", 10n, 250n);
    const proposal = mock.getProposal(0n);
    expect(proposal?.["total-reward"]).toBe(2500n);
  });

  it("preserves proposal count on rejection", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    mock.caller = "ST1MENTOR";
    mock.rejectProposal(0n);
    expect(mock.getProposalCountForUser("ST1MENTEE")).toBe(0n);
  });

  it("preserves proposal count on cancellation", () => {
    mock.createProposal("ST1MENTOR", 5n, 100n);
    mock.cancelProposal(0n);
    expect(mock.getProposalCountForUser("ST1MENTEE")).toBe(0n);
  });

  it("handles multiple proposals per user", () => {
    mock.state.maxProposalsPerUser = 3n;
    mock.createProposal("ST1MENTOR1", 2n, 100n);
    mock.createProposal("ST1MENTOR2", 3n, 200n);
    mock.createProposal("ST1mentor3", 1n, 300n);
    expect(mock.getProposalCountForUser("ST1MENTEE")).toBe(3n);
  });

  it("prevents proposal creation beyond limit", () => {
    mock.state.maxProposalsPerUser = 2n;
    mock.createProposal("ST1MENTOR1", 2n, 100n);
    mock.createProposal("ST1MENTOR2", 3n, 200n);
    const result = mock.createProposal("ST1MENTOR3", 1n, 300n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(311);
  });
});