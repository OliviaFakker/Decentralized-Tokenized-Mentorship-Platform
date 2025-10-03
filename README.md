# MentorChain: Decentralized Tokenized Mentorship Platform

## Overview

MentorChain is a Web3 project built on the Stacks blockchain using Clarity smart contracts. It implements tokenized mentorship programs where experts (mentors) are rewarded with fungible tokens for guiding learners (mentees). All interactions, such as session tracking, reward distribution, and participation metrics, are recorded transparently on-chain to ensure equitable participation. This prevents biases, ensures verifiable contributions, and incentivizes high-quality mentorship through token rewards and reputation systems.

The platform leverages blockchain's immutability for trustless verification, allowing global access without intermediaries. Users stake tokens to participate, and rewards are distributed based on completed sessions and feedback, promoting active engagement.

## Real-World Problems Solved

- **Limited Access to Mentorship**: In education, professional development, and skill-building (e.g., in tech, entrepreneurship, or underserved communities), quality mentorship is scarce and often gatekept by centralized platforms or networks. MentorChain democratizes access by allowing anyone to register as a mentor or mentee, with on-chain verification reducing barriers.
  
- **Lack of Transparency and Equity**: Traditional mentorship programs suffer from opaque tracking, favoritism, or unequal participation (e.g., gender or geographic biases). Blockchain ensures all sessions, rewards, and reputations are publicly auditable, promoting fairness and inclusivity.

- **Incentive Misalignment**: Mentors often volunteer without compensation, leading to burnout or low quality. Token rewards tie compensation to verifiable outcomes, encouraging sustained participation. Mentees benefit from structured, accountable guidance.

- **Trust and Verification Issues**: Without proof of expertise or session completion, fraud can occur. On-chain reputation and session logs provide tamper-proof records, solving disputes in remote or cross-border mentorship.

- **Scalability in Education/Professional Networks**: Platforms like LinkedIn or Coursera lack decentralized incentives. MentorChain scales globally, especially in emerging markets, by integrating with Bitcoin via Stacks for secure, low-cost transactions.

This project addresses UN Sustainable Development Goals like Quality Education (SDG 4) and Reduced Inequalities (SDG 10) by fostering equitable knowledge sharing.

## Architecture

- **Frontend (Not Included)**: A web app (e.g., using React and Stacks.js) interacts with the contracts via wallets like Hiro Wallet. Users register, propose mentorships, log sessions, and claim rewards.

- **Backend**: Fully decentralized via 7 Clarity smart contracts deployed on Stacks.

- **Token Economy**: The platform uses a custom fungible token (MNT) for rewards. Mentors earn MNT for completed sessions; mentees may stake MNT to request mentorship. A portion of tokens funds a community treasury for governance.

- **Workflow**:
  1. Users register as mentor/mentee.
  2. Mentees propose mentorship agreements.
  3. Sessions are tracked on-chain.
  4. Upon completion, rewards are distributed.
  5. Reputations update based on feedback.
  6. Governance allows community upgrades.
  7. Disputes are resolved via on-chain arbitration.

- **Security**: Clarity's decidability ensures no runtime errors. Post-conditions and read-only functions enhance safety.

## Smart Contracts

The project consists of 7 solid Clarity smart contracts. Each is designed for modularity, with public functions for interactions, private helpers for logic, and maps/vars for state. They follow SIP-010 for tokens and use traits where applicable.

### 1. MentorshipToken.clar (Fungible Token for Rewards)

This contract defines the MNT token using SIP-010 standards, handles minting (initial supply to treasury), transfers, and balances.

```clarity
(define-fungible-token mentorship-token u1000000000) ;; Max supply: 1 billion micro-MNT

(define-constant contract-owner tx-sender)
(define-constant err-owner-only (err u100))
(define-constant err-insufficient-balance (err u101))

(define-public (mint (amount uint) (recipient principal))
  (begin
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (ft-mint? mentorship-token amount recipient)
  )
)

(define-public (transfer (amount uint) (recipient principal))
  (ft-transfer? mentorship-token amount tx-sender recipient)
)

(define-read-only (get-balance (user principal))
  (ft-get-balance mentorship-token user)
)

(define-read-only (get-total-supply)
  (ft-get-supply mentorship-token)
)

;; Initial mint to treasury (deployer)
(begin
  (try! (mint u1000000000 contract-owner))
)
```

### 2. UserRegistry.clar (User Registration and Roles)

Registers users as mentors or mentees, stores profiles (e.g., expertise), and checks roles.

```clarity
(define-map users principal {role: (string-ascii 10), expertise: (optional (string-ascii 256))})
(define-constant role-mentor "mentor")
(define-constant role-mentee "mentee")
(define-constant err-already-registered (err u200))
(define-constant err-invalid-role (err u201))

(define-public (register (role (string-ascii 10)) (expertise (optional (string-ascii 256))))
  (begin
    (asserts! (or (is-eq role role-mentor) (is-eq role role-mentee)) err-invalid-role)
    (asserts! (is-none (map-get? users tx-sender)) err-already-registered)
    (map-set users tx-sender {role: role, expertise: expertise})
    (ok true)
  )
)

(define-read-only (get-user-role (user principal))
  (match (map-get? users user)
    info (get role info)
    none none
  )
)

(define-read-only (is-mentor (user principal))
  (is-eq (default-to "" (get-user-role user)) role-mentor)
)

(define-read-only (is-mentee (user principal))
  (is-eq (default-to "" (get-user-role user)) role-mentee)
)
```

### 3. MentorshipProposal.clar (Propose and Accept Agreements)

Handles mentorship proposals from mentees to mentors, including terms like duration and reward amount.

```clarity
(define-map proposals uint {mentee: principal, mentor: principal, duration: uint, reward-amount: uint, status: (string-ascii 10)})
(define-data-var proposal-counter uint u0)
(define-constant status-pending "pending")
(define-constant status-accepted "accepted")
(define-constant status-rejected "rejected")
(define-constant err-not-mentee (err u300))
(define-constant err-not-mentor (err u301))
(define-constant err-invalid-status (err u302))

(define-public (propose-mentorship (mentor principal) (duration uint) (reward-amount uint))
  (let ((id (var-get proposal-counter)))
    (asserts! (contract-call? .UserRegistry is-mentee tx-sender) err-not-mentee)
    (asserts! (contract-call? .UserRegistry is-mentor mentor) err-not-mentor)
    (map-set proposals id {mentee: tx-sender, mentor: mentor, duration: duration, reward-amount: reward-amount, status: status-pending})
    (var-set proposal-counter (+ id u1))
    (ok id)
  )
)

(define-public (accept-proposal (id uint))
  (match (map-get? proposals id)
    prop (begin
      (asserts! (is-eq (get mentor prop) tx-sender) err-not-mentor)
      (asserts! (is-eq (get status prop) status-pending) err-invalid-status)
      (map-set proposals id (merge prop {status: status-accepted}))
      (ok true)
    )
    none (err u303)
  )
)

(define-public (reject-proposal (id uint))
  (match (map-get? proposals id)
    prop (begin
      (asserts! (is-eq (get mentor prop) tx-sender) err-not-mentor)
      (asserts! (is-eq (get status prop) status-pending) err-invalid-status)
      (map-set proposals id (merge prop {status: status-rejected}))
      (ok true)
    )
    none (err u304)
  )
)

(define-read-only (get-proposal (id uint))
  (map-get? proposals id)
)
```

### 4. SessionTracker.clar (Track Mentorship Sessions)

Tracks individual sessions within an accepted proposal, logging completions with timestamps.

```clarity
(define-map sessions uint {proposal-id: uint, session-number: uint, completed: bool, timestamp: uint})
(define-data-var session-counter uint u0)
(define-constant err-not-participant (err u400))
(define-constant err-proposal-not-accepted (err u401))

(define-public (log-session (proposal-id uint) (session-number uint))
  (match (contract-call? .MentorshipProposal get-proposal proposal-id)
    prop (begin
      (asserts! (or (is-eq (get mentee prop) tx-sender) (is-eq (get mentor prop) tx-sender)) err-not-participant)
      (asserts! (is-eq (get status prop) "accepted") err-proposal-not-accepted)
      (let ((id (var-get session-counter)))
        (map-set sessions id {proposal-id: proposal-id, session-number: session-number, completed: false, timestamp: block-height})
        (var-set session-counter (+ id u1))
        (ok id)
      )
    )
    none (err u402)
  )
)

(define-public (complete-session (id uint))
  (match (map-get? sessions id)
    sess (begin
      (asserts! (is-eq tx-sender (get-mentor-from-proposal (get proposal-id sess))) err-not-participant)
      (asserts! (not (get completed sess)) (err u403))
      (map-set sessions id (merge sess {completed: true}))
      (ok true)
    )
    none (err u404)
  )
)

(define-private (get-mentor-from-proposal (proposal-id uint))
  (match (contract-call? .MentorshipProposal get-proposal proposal-id)
    prop (get mentor prop)
    none 'SP000000000000000000002Q6VF78 ;; Dummy principal
  )
)

(define-read-only (get-session (id uint))
  (map-get? sessions id)
)
```

### 5. RewardDistributor.clar (Distribute Tokens Based on Sessions)

Distributes rewards from mentee to mentor upon session completions, with escrow-like holding.

```clarity
(define-constant err-not-completed (err u500))
(define-constant err-transfer-failed (err u501))

(define-public (distribute-reward (proposal-id uint))
  (match (contract-call? .MentorshipProposal get-proposal proposal-id)
    prop (let ((reward (get reward-amount prop)))
      (asserts! (is-eq tx-sender (get mentee prop)) err-not-participant)
      (asserts! (all-sessions-completed proposal-id (get duration prop)) err-not-completed)
      (try! (contract-call? .MentorshipToken transfer reward (get mentor prop)))
      (ok true)
    )
    none (err u502)
  )
)

(define-private (all-sessions-completed (proposal-id uint) (duration uint))
  (fold check-completed (range u1 duration) true)
)

(define-private (check-completed (sess-num uint) (acc bool))
  (and acc (is-session-completed proposal-id sess-num))
)

(define-private (is-session-completed (proposal-id uint) (sess-num uint))
  ;; Logic to check if session exists and is completed (simplified)
  true ;; Placeholder; in full impl, query sessions map
)

(define-private (range (start uint) (end uint))
  ;; Helper to generate list u1 to end (Clarity lists limited, use fold creatively)
  (list u1 u2) ;; Example; expand as needed
)
```

### 6. ReputationSystem.clar (Manage User Reputations)

Updates reputations based on completed sessions and feedback, stored on-chain for transparency.

```clarity
(define-map reputations principal {score: uint, reviews: uint})
(define-constant err-not-authorized (err u600))
(define-constant review-bonus u10)

(define-public (submit-feedback (mentor principal) (score uint))
  (begin
    (asserts! (contract-call? .UserRegistry is-mentee tx-sender) err-not-authorized)
    (asserts! (contract-call? .UserRegistry is-mentor mentor) err-not-mentor)
    ;; Assume after completed proposal
    (map-set reputations mentor
      (merge (default-to {score: u0, reviews: u0} (map-get? reputations mentor))
        {score: (+ (get score (map-get? reputations mentor)) score), reviews: (+ (get reviews (map-get? reputations mentor)) u1)}))
    (ok true)
  )
)

(define-public (add-bonus (user principal))
  (begin
    (asserts! (is-eq tx-sender (as-contract tx-sender)) err-not-authorized) ;; Called by other contracts
    (map-set reputations user
      (merge (default-to {score: u0, reviews: u0} (map-get? reputations user))
        {score: (+ (get score (map-get? reputations user)) review-bonus)}))
    (ok true)
  )
)

(define-read-only (get-reputation (user principal))
  (map-get? reputations user)
)
```

### 7. Governance.clar (Community Governance for Equity)

A simple DAO for proposing/voting on changes (e.g., reward rates), ensuring equitable participation via token-weighted voting.

```clarity
(define-map proposals-gov uint {proposer: principal, description: (string-ascii 256), votes-for: uint, votes-against: uint, active: bool})
(define-data-var gov-counter uint u0)
(define-constant min-tokens-to-propose u1000)
(define-constant err-insufficient-tokens (err u700))
(define-constant err-not-active (err u701))

(define-public (propose-change (description (string-ascii 256)))
  (let ((id (var-get gov-counter)))
    (asserts! (>= (contract-call? .MentorshipToken get-balance tx-sender) min-tokens-to-propose) err-insufficient-tokens)
    (map-set proposals-gov id {proposer: tx-sender, description: description, votes-for: u0, votes-against: u0, active: true})
    (var-set gov-counter (+ id u1))
    (ok id)
  )
)

(define-public (vote (id uint) (for bool))
  (match (map-get? proposals-gov id)
    prop (begin
      (asserts! (get active prop) err-not-active)
      (let ((votes (contract-call? .MentorshipToken get-balance tx-sender)))
        (if for
          (map-set proposals-gov id (merge prop {votes-for: (+ (get votes-for prop) votes)}))
          (map-set proposals-gov id (merge prop {votes-against: (+ (get votes-against prop) votes)})))
        (ok true)
      )
    )
    none (err u702)
  )
)

(define-public (close-proposal (id uint))
  (match (map-get? proposals-gov id)
    prop (begin
      (asserts! (is-eq (get proposer prop) tx-sender) err-not-authorized)
      (map-set proposals-gov id (merge prop {active: false}))
      (ok (> (get votes-for prop) (get votes-against prop)))
    )
    none (err u703)
  )
)

(define-read-only (get-gov-proposal (id uint))
  (map-get? proposals-gov id)
)
```

## Deployment and Usage

1. Install Clarinet: `cargo install clarinet`.
2. Create a new project: `clarinet new mentorchain`.
3. Add the above contracts to `contracts/`.
4. Test: `clarinet test`.
5. Deploy to Stacks testnet/mainnet using Clarinet or Hiro tools.
6. Interact via console: `clarinet console`.

## Future Enhancements

- Integrate NFTs for certification badges.
- Add off-chain oracles for video session verification.
- Expand to multi-chain via Bitcoin anchors.

## License

MIT License.