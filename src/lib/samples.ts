export interface SampleMessage {
  id: string;
  label: string;
  offsetMs: number;
  text: string;
}

export const SAMPLE_CHAIN: SampleMessage[] = [
  {
    id: 'sample-1',
    label: '1. Courier SMS (2 days ago)',
    offsetMs: -2 * 24 * 60 * 60 * 1000,
    text: 'FedEx Alert: Your parcel #FX9021 is held at Mumbai Customs due to illegal items found inside. Update KYC immediately at https://fedex-customs.example/clear or call +91 98765 00001.',
  },
  {
    id: 'sample-2',
    label: '2. "Police Officer" WhatsApp (Yesterday)',
    offsetMs: -1 * 24 * 60 * 60 * 1000,
    text: 'This is Inspector Verma from Mumbai Police Cyber Crime Branch. A case is registered against you for money laundering in the FedEx parcel. Do not tell anyone and keep this secret. Contact +91 98765 00001.',
  },
  {
    id: 'sample-3',
    label: '3. Video Call & Transfer Demand (Now)',
    offsetMs: 0,
    text: 'Under Digital Arrest orders, join a WhatsApp video call immediately and stay on video. Transfer money Rs. 45000 to RBI verification account UPI scam.verify@ybl within 30 minutes to avoid arrest warrant.',
  },
];
