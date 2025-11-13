;; contracts/MentorshipProposal.clar
(define-constant ERR-NOT-AUTHORIZED u300)
(define-constant ERR-NOT-MENTEE u301)
(define-constant ERR-NOT-MENTOR u302)
(define-constant ERR-INVALID-DURATION u303)
(define-constant ERR-INVALID-REWARD u304)
(define-constant ERR-PROPOSAL-NOT-FOUND u305)
(define-constant ERR-INVALID-STATUS-TRANSITION u306)
(define-constant ERR-PROPOSAL-EXPIRED u307)
(define-constant ERR-ALREADY-ACCEPTED u308)
(define-constant ERR-ALREADY-REJECTED u309)
(define-constant ERR-PROPOSAL-CANCELLED u310)
(define-constant ERR-MAX-PROPOSALS-REACHED u311)

(define-constant STATUS-PENDING "pending")
(define-constant STATUS-ACCEPTED "accepted")
(define-constant STATUS-REJECTED "rejected")
(define-constant STATUS-CANCELLED "cancelled")
(define-constant STATUS-COMPLETED "completed")

(define-constant PROPOSAL-EXPIRY-BLOCKS u1440)
(define-constant MAX-PROPOSALS-PER-USER u100)

(define-data-var next-proposal-id uint u0)
(define-data-var max-proposals-per-user uint MAX-PROPOSALS-PER-USER)

(define-map proposals
  uint
  {
    mentee: principal,
    mentor: principal,
    duration-sessions: uint,
    reward-per-session: uint,
    total-reward: uint,
    status: (string-ascii 10),
    created-at: uint,
    updated-at: uint,
    expiry-at: uint,
    session-count: uint,
    completed-sessions: uint
  }
)

(define-map user-proposal-count principal uint)

(define-read-only (get-proposal (id uint))
  (map-get? proposals id)
)

(define-read-only (get-proposal-count-for-user (user principal))
  (default-to u0 (map-get? user-proposal-count user))
)

(define-read-only (is-valid-status (status (string-ascii 10)))
  (or
    (is-eq status STATUS-PENDING)
    (is-eq status STATUS-ACCEPTED)
    (is-eq status STATUS-REJECTED)
    (is-eq status STATUS-CANCELLED)
    (is-eq status STATUS-COMPLETED)
  )
)

(define-private (validate-duration (duration uint))
  (and (> duration u0) (<= duration u100))
)

(define-private (validate-reward (reward uint))
  (> reward u0)
)

(define-private (validate-mentee (mentee principal))
  (contract-call? .UserRegistry is-mentee mentee)
)

(define-private (validate-mentor (mentor principal))
  (contract-call? .UserRegistry is-mentor mentor)
)

(define-private (increment-proposal-count (user principal))
  (let ((current (get-proposal-count-for-user user)))
    (map-set user-proposal-count user (+ current u1))
  )
)

(define-private (decrement-proposal-count (user principal))
  (let ((current (get-proposal-count-for-user user)))
    (if (> current u0)
      (map-set user-proposal-count user (- current u1))
      true
    )
  )
)

(define-private (calculate-total-reward (duration uint) (reward-per-session uint))
  (* duration reward-per-session)
)

(define-public (create-proposal
  (mentor principal)
  (duration-sessions uint)
  (reward-per-session uint)
)
  (let (
    (proposal-id (var-get next-proposal-id))
    (current-count (get-proposal-count-for-user tx-sender))
    (total-reward (calculate-total-reward duration-sessions reward-per-session))
    (current-block block-height)
    (expiry (+ current-block PROPOSAL-EXPIRY-BLOCKS))
  )
    (asserts! (< current-count (var-get max-proposals-per-user)) (err ERR-MAX-PROPOSALS-REACHED))
    (try! (validate-mentee tx-sender))
    (try! (validate-mentor mentor))
    (asserts! (validate-duration duration-sessions) (err ERR-INVALID-DURATION))
    (asserts! (validate-reward reward-per-session) (err ERR-INVALID-REWARD))
    (asserts! (not (is-eq tx-sender mentor)) (err ERR-NOT-AUTHORIZED))

    (map-set proposals proposal-id
      {
        mentee: tx-sender,
        mentor: mentor,
        duration-sessions: duration-sessions,
        reward-per-session: reward-per-session,
        total-reward: total-reward,
        status: STATUS-PENDING,
        created-at: current-block,
        updated-at: current-block,
        expiry-at: expiry,
        session-count: u0,
        completed-sessions: u0
      }
    )

    (increment-proposal-count tx-sender)
    (var-set next-proposal-id (+ proposal-id u1))
    (ok proposal-id)
  )
)

(define-public (accept-proposal (id uint))
  (let ((proposal (unwrap! (get-proposal id) (err ERR-PROPOSAL-NOT-FOUND))))
    (asserts! (is-eq (get mentor proposal) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-eq (get status proposal) STATUS-PENDING) (err ERR-INVALID-STATUS-TRANSITION))
    (asserts! (<= block-height (get expiry-at proposal)) (err ERR-PROPOSAL-EXPIRED))

    (map-set proposals id (merge proposal {
      status: STATUS-ACCEPTED,
      updated-at: block-height
    }))

    (ok true)
  )
)

(define-public (reject-proposal (id uint))
  (let ((proposal (unwrap! (get-proposal id) (err ERR-PROPOSAL-NOT-FOUND))))
    (asserts! (is-eq (get mentor proposal) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-eq (get status proposal) STATUS-PENDING) (err ERR-INVALID-STATUS-TRANSITION))

    (map-set proposals id (merge proposal {
      status: STATUS-REJECTED,
      updated-at: block-height
    }))

    (decrement-proposal-count (get mentee proposal))
    (ok true)
  )
)

(define-public (cancel-proposal (id uint))
  (let ((proposal (unwrap! (get-proposal id) (err ERR-PROPOSAL-NOT-FOUND))))
    (asserts! (is-eq (get mentee proposal) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-eq (get status proposal) STATUS-PENDING) (err ERR-INVALID-STATUS-TRANSITION))

    (map-set proposals id (merge proposal {
      status: STATUS-CANCELLED,
      updated-at: block-height
    }))

    (decrement-proposal-count tx-sender)
    (ok true)
  )
)

(define-public (mark-session-completed (id uint))
  (let (
    (proposal (unwrap! (get-proposal id) (err ERR-PROPOSAL-NOT-FOUND)))
    (current-completed (get completed-sessions proposal))
    (total-required (get duration-sessions proposal))
  )
    (asserts! (or
      (is-eq tx-sender (get mentee proposal))
      (is-eq tx-sender (get mentor proposal))
    ) (err ERR-NOT-AUTHORIZED))

    (asserts! (is-eq (get status proposal) STATUS-ACCEPTED) (err ERR-INVALID-STATUS-TRANSITION))
    (asserts! (< current-completed total-required) (err ERR-INVALID-STATUS-TRANSITION))

    (let ((new-completed (+ current-completed u1)))
      (map-set proposals id (merge proposal {
        completed-sessions: new-completed,
        session-count: (+ (get session-count proposal) u1),
        updated-at: block-height,
        status: (if (is-eq new-completed total-required) STATUS-COMPLETED (get status proposal))
      }))

      (ok new-completed)
    )
  )
)

(define-read-only (is-proposal-active (id uint))
  (match (get-proposal id)
    proposal (and
      (is-eq (get status proposal) STATUS-ACCEPTED)
      (<= block-height (get expiry-at proposal))
    )
    false
  )
)

(define-read-only (get-active-proposals-for-mentee (mentee principal))
  (filter is-proposal-active (map (lambda (id) id) (range u0 (var-get next-proposal-id))))
)

(define-read-only (get-active-proposals-for-mentor (mentor principal))
  (filter
    (lambda (id)
      (match (get-proposal id)
        p (and
          (is-eq (get mentor p) mentor)
          (is-eq (get status p) STATUS-ACCEPTED)
          (<= block-height (get expiry-at p))
        )
        false
      )
    )
    (range u0 (var-get next-proposal-id))
  )
)

(define-public (set-max-proposals-per-user (new-max uint))
  (begin
    (asserts! (is-eq tx-sender (contract-call? .Governance get-admin)) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (var-set max-proposals-per-user new-max)
    (ok true)
  )
)