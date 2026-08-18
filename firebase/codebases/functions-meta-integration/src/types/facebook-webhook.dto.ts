/** Payload que a Meta envia no POST do webhook de leadgen. */
export interface FacebookLeadgenChangeValue {
  leadgen_id: string;
  page_id: string;
  form_id: string;
  created_time: number;
}

export interface FacebookWebhookChange {
  field: string;
  value: FacebookLeadgenChangeValue;
}

export interface FacebookWebhookEntry {
  id: string;
  time: number;
  changes: FacebookWebhookChange[];
}

export interface FacebookWebhookPayload {
  object: string;
  entry: FacebookWebhookEntry[];
}
