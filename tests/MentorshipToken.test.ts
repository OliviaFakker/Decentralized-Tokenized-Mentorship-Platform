import { describe, it, expect, beforeEach } from "vitest";
import { Buffer } from 'buffer';
import { ClarityValue, uintCV, ClarityType } from "@stacks/transactions";

const ERR_OWNER_ONLY = 100;
const ERR_NOT_AUTHORIZED = 101;
const ERR_INSUFFICIENT_BALANCE = 102;
const ERR_INVALID_AMOUNT = 103;
const ERR_PAUSED = 104;
const ERR_BLACKLISTED = 105;
const ERR_MAX_SUPPLY_EXCEEDED = 106;
const ERR_INVALID_RECIPIENT = 107;
const ERR_MINTER_LIMIT_EXCEEDED = 108;
const ERR_INVALID_MINTER = 109;
const ERR_ALREADY_PAUSED = 110;
const ERR_NOT_PAUSED = 111;
const ERR_INVALID_URI = 112;
const ERR_BURN_NOT_ALLOWED = 116;
const ERR_MINT_NOT_ALLOWED = 117;
const ERR_TRANSFER_NOT_ALLOWED = 118;

type Result<T> = { ok: true; value: T } | { ok: false; value: number };

class MentorshipTokenMock {
  state: {
    totalSupply: number;
    paused: boolean;
    tokenUri: string | null;
    minterCount: number;
    burnAllowed: boolean;
    mintAllowed: boolean;
    transferAllowed: boolean;
    minters: Map<string, boolean>;
    blacklisted: Map<string, boolean>;
    balances: Map<string, number>;
  } = {
    totalSupply: 0,
    paused: false,
    tokenUri: null,
    minterCount: 0,
    burnAllowed: true,
    mintAllowed: true,
    transferAllowed: true,
    minters: new Map(),
    blacklisted: new Map(),
    balances: new Map(),
  };
  owner: string = "ST1OWNER";
  maxSupply: number = 1000000000;
  decimals: number = 6;
  name: string = "Mentorship Token";
  symbol: string = "MNT";
  maxMinters: number = 10;
  caller: string = "ST1CALLER";
  events: Array<{ event: string; [key: string]: any }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      totalSupply: 0,
      paused: false,
      tokenUri: null,
      minterCount: 0,
      burnAllowed: true,
      mintAllowed: true,
      transferAllowed: true,
      minters: new Map(),
      blacklisted: new Map(),
      balances: new Map(),
    };
    this.events = [];
  }

  getName(): Result<string> {
    return { ok: true, value: this.name };
  }

  getSymbol(): Result<string> {
    return { ok: true, value: this.symbol };
  }

  getDecimals(): Result<number> {
    return { ok: true, value: this.decimals };
  }

  getBalance(account: string): Result<number> {
    return { ok: true, value: this.state.balances.get(account) || 0 };
  }

  getTotalSupply(): Result<number> {
    return { ok: true, value: this.state.totalSupply };
  }

  getTokenUri(): Result<string | null> {
    return { ok: true, value: this.state.tokenUri };
  }

  isPaused(): Result<boolean> {
    return { ok: true, value: this.state.paused };
  }

  isMinter(account: string): boolean {
    return this.state.minters.get(account) || false;
  }

  isBlacklisted(account: string): boolean {
    return this.state.blacklisted.get(account) || false;
  }

  getMinterCount(): Result<number> {
    return { ok: true, value: this.state.minterCount };
  }

  setTokenUri(newUri: string): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    if (newUri.length > 256) return { ok: false, value: ERR_INVALID_URI };
    this.state.tokenUri = newUri;
    return { ok: true, value: true };
  }

  addMinter(newMinter: string): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    if (this.state.minterCount >= this.maxMinters) return { ok: false, value: ERR_MINTER_LIMIT_EXCEEDED };
    this.state.minters.set(newMinter, true);
    this.state.minterCount++;
    return { ok: true, value: true };
  }

  removeMinter(minter: string): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    if (!this.isMinter(minter)) return { ok: false, value: ERR_INVALID_MINTER };
    this.state.minters.delete(minter);
    this.state.minterCount--;
    return { ok: true, value: true };
  }

  blacklistUser(user: string): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    this.state.blacklisted.set(user, true);
    return { ok: true, value: true };
  }

  unblacklistUser(user: string): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    this.state.blacklisted.delete(user);
    return { ok: true, value: true };
  }

  pauseContract(): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    if (this.state.paused) return { ok: false, value: ERR_ALREADY_PAUSED };
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    if (!this.state.paused) return { ok: false, value: ERR_NOT_PAUSED };
    this.state.paused = false;
    return { ok: true, value: true };
  }

  toggleBurn(allowed: boolean): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    this.state.burnAllowed = allowed;
    return { ok: true, value: true };
  }

  toggleMint(allowed: boolean): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    this.state.mintAllowed = allowed;
    return { ok: true, value: true };
  }

  toggleTransfer(allowed: boolean): Result<boolean> {
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    this.state.transferAllowed = allowed;
    return { ok: true, value: true };
  }

  mint(amount: number, recipient: string): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (!this.state.mintAllowed) return { ok: false, value: ERR_MINT_NOT_ALLOWED };
    if (!this.isMinter(this.caller)) return { ok: false, value: ERR_INVALID_MINTER };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (recipient === this.owner) return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (this.state.totalSupply + amount > this.maxSupply) return { ok: false, value: ERR_MAX_SUPPLY_EXCEEDED };
    const balance = this.state.balances.get(recipient) || 0;
    this.state.balances.set(recipient, balance + amount);
    this.state.totalSupply += amount;
    this.events.push({ event: "mint", amount, recipient });
    return { ok: true, value: true };
  }

  burn(amount: number, owner: string): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (!this.state.burnAllowed) return { ok: false, value: ERR_BURN_NOT_ALLOWED };
    if (this.caller !== this.owner) return { ok: false, value: ERR_OWNER_ONLY };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    const balance = this.state.balances.get(owner) || 0;
    if (balance < amount) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };
    this.state.balances.set(owner, balance - amount);
    this.state.totalSupply -= amount;
    this.events.push({ event: "burn", amount, owner });
    return { ok: true, value: true };
  }

  transfer(amount: number, sender: string, recipient: string, memo?: Buffer): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (!this.state.transferAllowed) return { ok: false, value: ERR_TRANSFER_NOT_ALLOWED };
    if (this.caller !== sender) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (this.isBlacklisted(sender)) return { ok: false, value: ERR_BLACKLISTED };
    if (recipient === this.owner) return { ok: false, value: ERR_INVALID_RECIPIENT };
    const senderBalance = this.state.balances.get(sender) || 0;
    if (senderBalance < amount) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };
    const recipientBalance = this.state.balances.get(recipient) || 0;
    this.state.balances.set(sender, senderBalance - amount);
    this.state.balances.set(recipient, recipientBalance + amount);
    this.events.push({ event: "transfer", amount, sender, recipient, memo });
    return { ok: true, value: true };
  }
}

describe("MentorshipToken", () => {
  let contract: MentorshipTokenMock;

  beforeEach(() => {
    contract = new MentorshipTokenMock();
    contract.reset();
    contract.owner = "ST1OWNER";
    contract.state.balances.set(contract.owner, 1000000000);
    contract.state.totalSupply = 1000000000;
    contract.state.minters.set(contract.owner, true);
    contract.state.minterCount = 1;
    contract.caller = "ST1CALLER";
  });

  it("gets name successfully", () => {
    const result = contract.getName();
    expect(result.ok).toBe(true);
    expect(result.value).toBe("Mentorship Token");
  });

  it("gets symbol successfully", () => {
    const result = contract.getSymbol();
    expect(result.ok).toBe(true);
    expect(result.value).toBe("MNT");
  });

  it("gets decimals successfully", () => {
    const result = contract.getDecimals();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(6);
  });

  it("gets balance successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.getBalance("ST1OWNER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1000000000);
  });

  it("gets total supply successfully", () => {
    const result = contract.getTotalSupply();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1000000000);
  });

  it("sets token uri successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.setTokenUri("https://example.com/token");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const uri = contract.getTokenUri();
    expect(uri.ok).toBe(true);
    expect(uri.value).toBe("https://example.com/token");
  });

  it("rejects set token uri by non-owner", () => {
    const result = contract.setTokenUri("https://example.com/token");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_OWNER_ONLY);
  });

  it("adds minter successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.addMinter("ST2MINTER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.isMinter("ST2MINTER")).toBe(true);
  });

  it("rejects add minter by non-owner", () => {
    const result = contract.addMinter("ST2MINTER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_OWNER_ONLY);
  });

  it("removes minter successfully", () => {
    contract.caller = "ST1OWNER";
    contract.addMinter("ST2MINTER");
    const result = contract.removeMinter("ST2MINTER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.isMinter("ST2MINTER")).toBe(false);
  });

  it("blacklists user successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.blacklistUser("ST3USER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.isBlacklisted("ST3USER")).toBe(true);
  });

  it("unblacklists user successfully", () => {
    contract.caller = "ST1OWNER";
    contract.blacklistUser("ST3USER");
    const result = contract.unblacklistUser("ST3USER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.isBlacklisted("ST3USER")).toBe(false);
  });

  it("pauses contract successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.pauseContract();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const paused = contract.isPaused();
    expect(paused.ok).toBe(true);
    expect(paused.value).toBe(true);
  });

  it("unpauses contract successfully", () => {
    contract.caller = "ST1OWNER";
    contract.pauseContract();
    const result = contract.unpauseContract();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const paused = contract.isPaused();
    expect(paused.ok).toBe(true);
    expect(paused.value).toBe(false);
  });

  it("toggles burn successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.toggleBurn(false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.burnAllowed).toBe(false);
  });

  it("toggles mint successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.toggleMint(false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.mintAllowed).toBe(false);
  });

  it("toggles transfer successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.toggleTransfer(false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.transferAllowed).toBe(false);
  });

  it("rejects mint when paused", () => {
    contract.caller = "ST1OWNER";
    contract.pauseContract();
    const result = contract.mint(100, "ST4RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PAUSED);
  });

  it("rejects mint by non-minter", () => {
    const result = contract.mint(100, "ST4RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_MINTER);
  });

  it("burns successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.burn(100, "ST1OWNER");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const balance = contract.getBalance("ST1OWNER");
    expect(balance.ok).toBe(true);
    expect(balance.value).toBe(999999900);
    expect(contract.events[0].event).toBe("burn");
  });

  it("rejects burn by non-owner", () => {
    const result = contract.burn(100, "ST1OWNER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_OWNER_ONLY);
  });

  it("transfers successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.transfer(100, "ST1OWNER", "ST5RECIPIENT");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const senderBalance = contract.getBalance("ST1OWNER");
    expect(senderBalance.ok).toBe(true);
    expect(senderBalance.value).toBe(999999900);
    const recipientBalance = contract.getBalance("ST5RECIPIENT");
    expect(recipientBalance.ok).toBe(true);
    expect(recipientBalance.value).toBe(100);
    expect(contract.events[0].event).toBe("transfer");
  });

  it("rejects transfer when paused", () => {
    contract.caller = "ST1OWNER";
    contract.pauseContract();
    const result = contract.transfer(100, "ST1OWNER", "ST5RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PAUSED);
  });

  it("rejects transfer from blacklisted sender", () => {
    contract.caller = "ST1OWNER";
    contract.blacklistUser("ST1OWNER");
    const result = contract.transfer(100, "ST1OWNER", "ST5RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_BLACKLISTED);
  });

  it("rejects transfer with insufficient balance", () => {
    contract.caller = "ST1OWNER";
    const result = contract.transfer(1000000001, "ST1OWNER", "ST5RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INSUFFICIENT_BALANCE);
  });

  it("uses clarity types for amounts", () => {
    const amountCV: ClarityValue = uintCV(100);
    expect(amountCV.type).toBe(ClarityType.UInt);
  });
});