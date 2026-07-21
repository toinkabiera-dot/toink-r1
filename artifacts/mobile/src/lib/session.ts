export interface StationSession {
  stationId: number;
  stationName: string;
  token: string;
  deviceId?: string;
}

export interface StaffSession {
  staffId: number;
  staffName: string;
}

export const getStationSession = (): StationSession | null => {
  try {
    const data = localStorage.getItem('stationSession');
    return data ? JSON.parse(data) : null;
  } catch (e) {
    return null;
  }
};

export const setStationSession = (session: StationSession) => {
  localStorage.setItem('stationSession', JSON.stringify(session));
};

export const clearStationSession = () => {
  localStorage.removeItem('stationSession');
};

export const getStaffSession = (): StaffSession | null => {
  try {
    const data = sessionStorage.getItem('staffSession');
    return data ? JSON.parse(data) : null;
  } catch (e) {
    return null;
  }
};

export const setStaffSession = (session: StaffSession) => {
  sessionStorage.setItem('staffSession', JSON.stringify(session));
};

export const clearStaffSession = () => {
  sessionStorage.removeItem('staffSession');
};
