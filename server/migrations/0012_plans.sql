-- 구독 플랜 (11단계). 새 가게는 베타(Pro 기능 전부). 결제 정보 자체(카드·계좌)는 Stripe에만 있고 여기엔 없다.
ALTER TABLE shops ADD COLUMN plan_status TEXT NOT NULL DEFAULT 'beta';   -- beta | trial | active | past_due | canceled
ALTER TABLE shops ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'pro';      -- starter | pro
ALTER TABLE shops ADD COLUMN plan_ends_at TEXT;
ALTER TABLE shops ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE shops ADD COLUMN stripe_subscription_id TEXT;
CREATE INDEX shops_stripe_sub ON shops (stripe_subscription_id);
CREATE INDEX shops_stripe_cus ON shops (stripe_customer_id);
