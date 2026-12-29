export type RentalBookingStatus = 'confirmed' | 'completed' | 'absent' | 'cancelled';
export type RentalPaymentStatus = 'unpaid' | 'deposit' | 'paid' | 'refunded';
export type RentalTransactionType = 'collection' | 'refund';

export interface RentalBooking {
  id: string;
  seriesId: string;
  logicalScheduleId?: string;
  slotId?: string;
  monthlyPeriodId?: string;
  sessionType?: 'scheduled' | 'rescheduled' | 'makeup';
  originalSessionId?: string;
  customerId: string;
  name: string;
  renterName: string;
  renterPhone: string;
  roomName: string;
  date: string;
  startTime: string;
  endTime: string;
  airConditioning: boolean;
  amount: number;
  status: RentalBookingStatus;
  note: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RentalPayment {
  id: string;
  version?: number;
  receiptNumber?: string;
  slotId?: string;
  bookingId: string;
  cycleId?: string;
  monthlyPeriodId?: string;
  date: string;
  amount: number;
  transactionType: RentalTransactionType;
  method: 'cash' | 'bank';
  note: string;
  createdAt?: string;
  createdBy?: string;
}

export interface RentalCycle {
  id: string;
  logicalScheduleId: string;
  name: string;
  renterName: string;
  startDate: string;
  endDate: string;
  cycleSessions: number;
  scheduledSessions: number;
  unitPrice: number;
  due: number;
  status: string;
  note: string;
}

export interface RentalMonthlyPeriod {
  id: string;
  version?: number;
  slotId: string;
  name: string;
  startDate: string;
  endDate: string;
  plannedSessions: number;
  completedSessions: number;
  absentSessions: number;
  makeupSessions: number;
  unitPrice: number;
  estimate: number;
  due: number;
  paid: number;
  balance: number;
  status: string;
  monthKey: string;
  lastSessionDate: string;
}

export interface RentalSlot {
  id: string;
  version?: number;
  name: string;
  customerId: string;
  renterName: string;
  renterPhone: string;
  roomName: string;
  startDate: string;
  endDate: string;
  weeklyRule: string;
  weeklySessions: number;
  unitPrice: number;
  status: 'active' | 'paused' | 'ended';
  note: string;
}

export interface RentalCustomer {
  id: string;
  name: string;
  phone: string;
  status: 'active' | 'inactive';
  note: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RentalSeries {
  id: string;
  name: string;
  customerId: string;
  roomName: string;
  startDate: string;
  endDate: string;
  repeatRule: string;
  status: 'active' | 'cancelled';
  note: string;
}

export interface RentalPricePlan {
  id: string;
  name: string;
  amount: number;
  durationMinutes: number;
  airConditioning: boolean;
  status: 'active' | 'inactive';
  order: number;
  note: string;
}
