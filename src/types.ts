export type FlightKey = '' | 'Club' | 'Mutual' | 'AEF' | 'Other';

export interface FlightRecord {
  id: string;
  index: number;
  date: string;
  key: FlightKey;
  payingPerson: string;
  secondPerson: string;
  tugReg: string;
  gliderReg: string;
  
  // Timestamps
  takeoffTime: number | null;
  releaseTime: number | null;
  landingTime: number | null;
  
  // Durations (milliseconds)
  tugDuration: number;
  gliderDuration: number;
  
  remarks: string;
  tugStatus: 'ready' | 'towing' | 'landed';
  gliderStatus: 'ready' | 'flying' | 'landed';
  status: 'ready' | 'towing' | 'released' | 'landed';
  launchType: 'tug' | 'winch' | 'self';
  userId: string;
  updatedAt: any;
}

export interface FlightSheet {
  id: string;
  date: string;
  flights: FlightRecord[];
  userId: string;
  createdAt: any;
}

export interface AppState {
  flights: FlightRecord[];
  archivedSheets: FlightSheet[];
}
