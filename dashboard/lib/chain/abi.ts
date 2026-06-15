// Hand-written ABIs. Names, argument order, and struct field order match
// Plan 1's on-chain ABI EXACTLY. The runtime writes these; the dashboard reads them.

// struct Decision { bytes32 assetId; uint8 side; uint256 sizePct; uint256 leverageX; }
const decisionStruct = {
  name: "d",
  type: "tuple",
  components: [
    { name: "assetId", type: "bytes32" },
    { name: "side", type: "uint8" },
    { name: "sizePct", type: "uint256" },
    { name: "leverageX", type: "uint256" },
  ],
} as const;

// struct Mandate { uint256 maxLeverageX; uint256 maxPositionSizePct; uint256 maxDrawdownBps;
//                  uint256 maxDailyLossBps; bytes32[] allowedAssets; }
const mandateStruct = {
  name: "m",
  type: "tuple",
  components: [
    { name: "maxLeverageX", type: "uint256" },
    { name: "maxPositionSizePct", type: "uint256" },
    { name: "maxDrawdownBps", type: "uint256" },
    { name: "maxDailyLossBps", type: "uint256" },
    { name: "allowedAssets", type: "bytes32[]" },
  ],
} as const;

export const registryAbi = [
  {
    type: "function",
    name: "isEligible",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "minBond", type: "uint256" },
      { name: "minScore", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "getAgentProfile",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [
      { name: "bond", type: "uint256" },
      { name: "score", type: "uint256" },
      { name: "activeClaimsCount", type: "uint256" },
      { name: "coverageCapValue", type: "uint256" },
      { name: "identityURI", type: "string" },
    ],
  },
  {
    type: "function",
    name: "feeBps",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export const reputationOracleAbi = [
  {
    type: "function",
    name: "recordOutcome",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "realizedPnlBps", type: "int256" },
      { name: "weight", type: "uint256" },
      { name: "evidenceHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "scoreOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "event",
    name: "OutcomeRecorded",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "realizedPnlBps", type: "int256", indexed: false },
      { name: "weight", type: "uint256", indexed: false },
      { name: "evidenceHash", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ScoreUpdated",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "newScore", type: "uint256", indexed: false },
    ],
  },
] as const;

export const bondVaultAbi = [
  {
    type: "function",
    name: "depositBond",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "bondOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "isLocked",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "event",
    name: "BondDeposited",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Slashed",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "reasonHash", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BondLocked",
    inputs: [{ name: "agentId", type: "uint256", indexed: true }],
  },
  {
    type: "event",
    name: "BondUnlocked",
    inputs: [{ name: "agentId", type: "uint256", indexed: true }],
  },
] as const;

export const insurancePoolAbi = [
  {
    type: "function",
    name: "fileClaim",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "evidenceHash", type: "bytes32" },
    ],
    outputs: [{ name: "claimId", type: "uint256" }],
  },
  {
    type: "function",
    name: "coverageCap",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "poolBalance",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "activeClaims",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    // Matches IInsurancePool exactly: ClaimFiled(uint256 indexed claimId,
    // uint256 indexed agentId, uint256 amount). No evidenceHash on the event.
    type: "event",
    name: "ClaimFiled",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "agentId", type: "uint256", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    // Matches IInsurancePool: ClaimResolved(uint256 indexed claimId, bool
    // approved, uint256 payout).
    type: "event",
    name: "ClaimResolved",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "approved", type: "bool", indexed: false },
      { name: "payout", type: "uint256", indexed: false },
    ],
  },
  {
    // Matches IInsurancePool: PayoutSent(uint256 indexed claimId, address
    // indexed to, uint256 amount). Indexed by recipient, not agentId.
    type: "event",
    name: "PayoutSent",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
] as const;

export const decisionLogAbi = [
  {
    type: "function",
    name: "commitDecision",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "commitHash", type: "bytes32" },
      { name: "mandateVersion", type: "uint256" },
    ],
    outputs: [{ name: "commitId", type: "uint256" }],
  },
  {
    type: "function",
    name: "revealDecision",
    stateMutability: "nonpayable",
    inputs: [
      { name: "commitId", type: "uint256" },
      decisionStruct,
      { name: "nonce", type: "bytes32" },
      { name: "thesisHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getCommit",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { name: "agentId", type: "uint256" },
      { name: "commitHash", type: "bytes32" },
      { name: "mandateVersion", type: "uint256" },
      { name: "revealed", type: "bool" },
      { name: "timestamp", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "getReveal",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      {
        name: "d",
        type: "tuple",
        components: [
          { name: "assetId", type: "bytes32" },
          { name: "side", type: "uint8" },
          { name: "sizePct", type: "uint256" },
          { name: "leverageX", type: "uint256" },
        ],
      },
      { name: "thesisHash", type: "bytes32" },
    ],
  },
  {
    type: "event",
    name: "DecisionCommitted",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "agentId", type: "uint256", indexed: true },
      { name: "commitHash", type: "bytes32", indexed: false },
      { name: "mandateVersion", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "DecisionRevealed",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "agentId", type: "uint256", indexed: true },
      { name: "thesisHash", type: "bytes32", indexed: false },
    ],
  },
] as const;

export const riskMandateAbi = [
  {
    type: "function",
    name: "publishMandate",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentId", type: "uint256" }, mandateStruct],
    outputs: [{ name: "version", type: "uint256" }],
  },
  {
    type: "function",
    name: "amendStrategy",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      mandateStruct,
      { name: "postmortemURI", type: "string" },
    ],
    outputs: [{ name: "newVersion", type: "uint256" }],
  },
  {
    type: "function",
    name: "currentVersion",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "mandateOf",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "version", type: "uint256" },
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "maxLeverageX", type: "uint256" },
          { name: "maxPositionSizePct", type: "uint256" },
          { name: "maxDrawdownBps", type: "uint256" },
          { name: "maxDailyLossBps", type: "uint256" },
          { name: "allowedAssets", type: "bytes32[]" },
        ],
      },
    ],
  },
  {
    type: "event",
    name: "MandatePublished",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "version", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "StrategyAmended",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "newVersion", type: "uint256", indexed: false },
      { name: "postmortemURI", type: "string", indexed: false },
    ],
  },
] as const;

export const mandateMonitorAbi = [
  {
    type: "function",
    name: "checkAndEnforce",
    stateMutability: "nonpayable",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "isViolation",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { name: "violated", type: "bool" },
      { name: "reasonHash", type: "bytes32" },
    ],
  },
  {
    type: "event",
    name: "MandateChecked",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "violated", type: "bool", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ViolationDetected",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "agentId", type: "uint256", indexed: true },
      { name: "reasonHash", type: "bytes32", indexed: false },
    ],
  },
] as const;

export const identityAbi = [
  {
    type: "function",
    name: "ownerOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "identityURI",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "uint256" }],
    outputs: [{ name: "", type: "string" }],
  },
] as const;
