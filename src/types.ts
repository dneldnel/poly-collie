export interface LeaderTrade {
  id: string;
  asset_id: string;
  market: string;
  side: string;
  size: string;
  price: string;
  match_time: string;
  slug?: string;
  eventSlug?: string;
  outcome?: string;
  title?: string;
}

export interface ActivityTradePayload {
  type?: string;
  asset?: string;
  conditionId?: string;
  proxyWallet?: string;
  side?: string;
  size?: number;
  price?: number;
  timestamp?: number;
  transactionHash?: string;
  slug?: string;
  eventSlug?: string;
  outcome?: string;
  title?: string;
}
