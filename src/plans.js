// Subscription plans and usage limits (the SaaS business model in code).
const PLANS = {
  free:     { priceInr: 0,    maxBookingsPerMonth: 20 },
  pro:      { priceInr: 499,  maxBookingsPerMonth: 500 },
  business: { priceInr: 1499, maxBookingsPerMonth: Infinity },
};

module.exports = { PLANS };
