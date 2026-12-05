CREATE TABLE "Launch" (
    "chainId" INTEGER NOT NULL,
    "tokenAddress" VARCHAR(42) NOT NULL,
    "creatorAddress" VARCHAR(42),
    "metadata" JSONB NOT NULL,
    "indexedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Launch_pkey" PRIMARY KEY ("chainId", "tokenAddress")
);

CREATE INDEX "Launch_creatorAddress_indexedAt_idx"
    ON "Launch"("creatorAddress", "indexedAt");

CREATE TABLE "TransactionJournal" (
    "chainId" INTEGER NOT NULL,
    "transactionHash" VARCHAR(66) NOT NULL,
    "walletAddress" VARCHAR(42),
    "action" VARCHAR(40) NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "request" JSONB,
    "receipt" JSONB,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMPTZ(3),

    CONSTRAINT "TransactionJournal_pkey" PRIMARY KEY ("chainId", "transactionHash")
);

CREATE INDEX "TransactionJournal_walletAddress_submittedAt_idx"
    ON "TransactionJournal"("walletAddress", "submittedAt");

CREATE TABLE "OperatorPolicyReview" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "reviewerAddress" VARCHAR(42) NOT NULL,
    "scope" VARCHAR(64) NOT NULL,
    "terms" JSONB NOT NULL,
    "reviewedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperatorPolicyReview_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OperatorPolicyReview_chainId_reviewerAddress_reviewedAt_idx"
    ON "OperatorPolicyReview"("chainId", "reviewerAddress", "reviewedAt");

CREATE TABLE "DeploymentJob" (
    "id" TEXT NOT NULL,
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "environment" VARCHAR(16) NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "sourceRevision" TEXT,
    "targetUrl" TEXT,
    "errorCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DeploymentJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeploymentJob_idempotencyKey_key"
    ON "DeploymentJob"("idempotencyKey");

CREATE INDEX "DeploymentJob_environment_status_createdAt_idx"
    ON "DeploymentJob"("environment", "status", "createdAt");
