/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { 
  Plane, 
  Archive, 
  Clock, 
  Trash2, 
  Plus,
  Play,
  ArrowDownLeft,
  LogOut,
  Save,
  CheckCircle2,
  ChevronLeft,
  ChevronDown,
  Eye,
  Calendar,
  LogIn,
  Shield,
  Users,
  History,
  ClipboardList,
  Ban,
  Edit,
  Wind,
  Thermometer,
  Cloud,
  Sun,
  CloudRain,
  Droplets,
  Lock,
  FileDown,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  X,
  MessageSquare
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { FlightRecord, FlightKey, FlightSheet } from './types';
import { RegistrationSelect } from './components/RegistrationSelect';
import { PilotSelect } from './components/PilotSelect';
import gscLogo from './assets/images/gsc_logo.png';
const ORIGINAL_GSC_LOGO_URL = 'https://images.squarespace-cdn.com/content/v1/69e1fcdc09b9651cd7eed06a/3b4945de-c277-48f1-b366-ecf1bade1786/wp-content_uploads_2020_11_cropped-GSC-Logo-512-300x300.png';
import { 
  auth, 
  db, 
  signInWithGoogle, 
  logout, 
  handleFirestoreError, 
  OperationType 
} from './lib/firebase';
import { 
  onAuthStateChanged, 
  User 
} from 'firebase/auth';
import { 
  collection, 
  onSnapshot, 
  query, 
  where, 
  doc, 
  getDoc,
  setDoc, 
  deleteDoc, 
  serverTimestamp,
  orderBy,
  limit
} from 'firebase/firestore';

// --- Utilities ---

const formatDuration = (ms: number) => {
  if (ms <= 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pMin = minutes.toString().padStart(2, '0');
  const pSec = seconds.toString().padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pMin}:${pSec}`;
  }
  return `${pMin}:${pSec}`;
};

const Duration = ({ ms, className = "" }: { ms: number; className?: string }) => {
  if (ms <= 0) {
    return (
      <span className={`inline-flex items-baseline gap-0.5 font-mono font-black ${className}`}>
        <span>00</span><small className="text-[0.88em] opacity-90 font-extrabold uppercase tracking-tight">m</small>
        <span className="ml-0.5">00</span><small className="text-[0.88em] opacity-90 font-extrabold uppercase tracking-tight">s</small>
      </span>
    );
  }
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return (
    <span className={`inline-flex items-baseline gap-0.5 font-mono font-black ${className}`}>
      {hours > 0 && (
        <>
          <span>{hours}</span><small className="text-[0.88em] opacity-90 font-extrabold uppercase tracking-tight">h</small>
        </>
      )}
      <span className={hours > 0 ? 'ml-0.5' : ''}>
        {minutes.toString().padStart(hours > 0 ? 2 : 1, '0')}
      </span>
      <small className="text-[0.88em] opacity-90 font-extrabold uppercase tracking-tight">m</small>
      <span className="ml-0.5">
        {seconds.toString().padStart(2, '0')}
      </span>
      <small className="text-[0.88em] opacity-90 font-extrabold uppercase tracking-tight">s</small>
    </span>
  );
};

const formatTime = (timestamp: number | null) => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const h = date.getHours().toString().padStart(2, '0');
  const m = date.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
};

const parseTimeToTimestamp = (timeStr: string, originalTs: number | null) => {
  if (!timeStr) return null;
  const parts = timeStr.split(':').map(Number);
  const hours = parts[0] || 0;
  const minutes = parts[1] || 0;
  const seconds = parts[2] || 0;
  const date = originalTs ? new Date(originalTs) : new Date();
  date.setHours(hours, minutes, seconds, 0);
  return date.getTime();
};

const calculateFlightCost = (
  flight: FlightRecord,
  settings: {
    gliderRegs: string[];
    tugRegs: string[];
    gliderCosts?: { [reg: string]: number };
    tugCosts?: { [reg: string]: number };
  }
) => {
  const gliderReg = (flight.gliderReg || '').trim();
  const tugReg = (flight.tugReg || '').trim();

  const gliderCostPerMin = settings?.gliderCosts?.[gliderReg] ?? 0;
  const tugCostPerMin = settings?.tugCosts?.[tugReg] ?? 0;

  const takeoff = flight.takeoffTime || 0;
  const landing = flight.landingTime || 0;
  const release = flight.releaseTime || 0;

  let gliderDurationMs = 0;
  if (landing && takeoff && landing > takeoff) {
    gliderDurationMs = landing - takeoff;
  } else if (flight.gliderDuration && (flight.gliderStatus === 'landed' || landing > 0)) {
    gliderDurationMs = flight.gliderDuration;
  } else if (takeoff && flight.gliderStatus === 'flying') {
    gliderDurationMs = Math.max(0, Date.now() - takeoff);
  } else if (flight.gliderDuration) {
    gliderDurationMs = flight.gliderDuration;
  }

  let tugDurationMs = 0;
  if (flight.launchType === 'tug') {
    if (release && takeoff && release > takeoff) {
      tugDurationMs = release - takeoff;
    } else if (flight.tugDuration && (flight.tugStatus === 'landed' || release > 0)) {
      tugDurationMs = flight.tugDuration;
    } else if (takeoff && flight.tugStatus === 'towing') {
      tugDurationMs = Math.max(0, Date.now() - takeoff);
    } else if (flight.tugDuration) {
      tugDurationMs = flight.tugDuration;
    }
  }

  const gliderMin = gliderDurationMs / 60000;
  const tugMin = tugDurationMs / 60000;

  const gliderCost = gliderMin * gliderCostPerMin;
  const tugCost = tugMin * tugCostPerMin;
  const winchFlatFee = flight.launchType === 'winch' ? 15 : 0;

  return gliderCost + tugCost + winchFlatFee;
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [view, setView] = useState<'sheet' | 'archived' | 'admin'>('sheet');
  const [flights, setFlights] = useState<FlightRecord[]>([]);
  const [activeFlightsLoading, setActiveFlightsLoading] = useState(true);
  const [archived, setArchived] = useState<FlightSheet[]>([]);
  const [archivedLoading, setArchivedLoading] = useState(true);
  const [users, setUsers] = useState<any[]>([]);
  const [adminLogs, setAdminLogs] = useState<any[]>([]);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [adminTab, setAdminTab] = useState<'users' | 'logs' | 'history' | 'registrations'>('users');
  const [dropdownSettings, setDropdownSettings] = useState<{
    gliderRegs: string[];
    tugRegs: string[];
    gliderCosts?: { [reg: string]: number };
    tugCosts?: { [reg: string]: number };
    pilots?: string[];
  }>({
    gliderRegs: ["G-CLUB", "G-BGA1", "G-BGA2", "G-BGA3"],
    tugRegs: ["G-TUG1", "G-TUG2", "G-BGAX"],
    gliderCosts: {},
    tugCosts: {},
    pilots: []
  });
  const [newGliderReg, setNewGliderReg] = useState('');
  const [newTugReg, setNewTugReg] = useState('');
  const [newPilotName, setNewPilotName] = useState('');
  const [selectedSheet, setSelectedSheet] = useState<FlightSheet | null>(null);
  const [now, setNow] = useState(Date.now());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [weather, setWeather] = useState<any>(null);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [showFinaliseModal, setShowFinaliseModal] = useState(false);
  const [undoStack, setUndoStack] = useState<{
    id: string;
    type: 'create' | 'delete' | 'update';
    description: string;
    data: {
      id: string;
      flightData?: any;
      previousFields?: Partial<FlightRecord>;
    }
  }[]>([]);

  const [activeRemarksFlightId, setActiveRemarksFlightId] = useState<string | null>(null);
  const [remarksInputText, setRemarksInputText] = useState('');
  const [showChangeLogModal, setShowChangeLogModal] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchWeather = async (retries = 3, delay = 2000): Promise<void> => {
      try {
        const response = await fetch('/api/weather');
        if (!response.ok) {
          throw new Error(`HTTP error! Status: ${response.status}`);
        }
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/json')) {
          throw new Error('Response was not JSON');
        }
        const data = await response.json();
        if (active && data) {
          // Map Weathercloud fields to our component expectations
          // Weathercloud provides: temp, hum, wspd, wdir, rain, weather_code etc.
          const mappedWeather = {
            temperature_2m: parseFloat(data.temp || "0"),
            relative_humidity_2m: parseInt(data.hum || "0"),
            apparent_temperature: parseFloat(data.heat_index || data.temp || "0"),
            wind_speed_10m: parseFloat(data.wspd || "0"), // We'll keep the raw value and adjust label if needed
            wind_direction_10m: parseInt(data.wdir || "0"),
            weather_code: parseInt(data.weather_code || "0")
          };
          setWeather(mappedWeather);
        }
      } catch (e: any) {
        if (active) {
          if (retries > 0) {
            console.warn(`Weather fetch failed, retrying in ${delay}ms... (${retries} retries left)`, e.message || e);
            setTimeout(() => {
              if (active) {
                fetchWeather(retries - 1, delay * 2);
              }
            }, delay);
          } else {
            console.error("Failed to fetch weather after all retries", e.message || e);
          }
        }
      }
    };
    fetchWeather();
    const interval = setInterval(() => {
      fetchWeather();
    }, 300000); // 5 mins for live station
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);
  const [pendingTime, setPendingTime] = useState<{ id: string, field: 'takeoffTime' | 'releaseTime' | 'landingTime', value: string, isArchive?: boolean } | null>(null);

  // Auth Listener
  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setAuthLoading(false);
      
      if (u) {
        // First check if user exists and is revoked
        const userDoc = await getDoc(doc(db, 'users', u.uid));
        const userData = userDoc.data();
        
        if (userData?.isRevoked) {
          alert("Your access has been revoked by an administrator.");
          logout();
          return;
        }

        setUser(u);
        
        // Record login in history
        try {
          const logId = crypto.randomUUID();
          await setDoc(doc(db, 'loginHistory', logId), {
            id: logId,
            timestamp: serverTimestamp(),
            userId: u.uid,
            userEmail: u.email,
            displayName: u.displayName
          });

          // Update user profile
          await setDoc(doc(db, 'users', u.uid), {
            uid: u.uid,
            email: u.email,
            displayName: u.displayName,
            photoURL: u.photoURL,
            lastLogin: serverTimestamp(),
            emailVerified: u.emailVerified
          }, { merge: true });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${u.uid}`);
        }
      } else {
        setUser(null);
      }
    });
  }, []);

  // Load and listen to Registrations settings from Firestore
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'settings', 'registrations'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setDropdownSettings({
          gliderRegs: Array.isArray(data.gliderRegs) ? data.gliderRegs : ["G-CLUB", "G-BGA1", "G-BGA2", "G-BGA3"],
          tugRegs: Array.isArray(data.tugRegs) ? data.tugRegs : ["G-TUG1", "G-TUG2", "G-BGAX"],
          gliderCosts: data.gliderCosts || {},
          tugCosts: data.tugCosts || {},
          pilots: Array.isArray(data.pilots) 
            ? [...data.pilots].sort((a: string, b: string) => a.localeCompare(b)) 
            : []
        });
      }
    }, (err) => {
      console.error("Error reading settings registrations document:", err);
    });
    return () => unsub();
  }, [user]);

  // Admin Data Syncs
  useEffect(() => {
    if (!user || view !== 'admin') return;

    // Users sync
    const qUsers = query(collection(db, 'users'), orderBy('lastLogin', 'desc'));
    const unsubUsers = onSnapshot(qUsers, (snap) => setUsers(snap.docs.map(d => d.data())), (err) => handleFirestoreError(err, OperationType.LIST, 'users'));

    // Logs sync
    const qLogs = query(collection(db, 'systemLogs'), orderBy('timestamp', 'desc'), limit(100));
    const unsubLogs = onSnapshot(qLogs, (snap) => setAdminLogs(snap.docs.map(d => d.data())), (err) => handleFirestoreError(err, OperationType.LIST, 'systemLogs'));

    // History sync
    const qHistory = query(collection(db, 'loginHistory'), orderBy('timestamp', 'desc'), limit(100));
    const unsubHist = onSnapshot(qHistory, (snap) => setLoginHistory(snap.docs.map(d => d.data())), (err) => handleFirestoreError(err, OperationType.LIST, 'loginHistory'));

    return () => { unsubUsers(); unsubLogs(); unsubHist(); };
  }, [user, view]);

  const logAction = async (action: string, details: string, targetId?: string) => {
    if (!user) return;
    try {
      const logId = crypto.randomUUID();
      await setDoc(doc(db, 'systemLogs', logId), {
        id: logId,
        timestamp: serverTimestamp(),
        action,
        details,
        userId: user.uid,
        userEmail: user.email,
        targetId: targetId || null
      });
    } catch (e) {
      console.warn("Audit logging failed:", e);
    }
  };

const ADMIN_PASSWORD = 'GSCGSCGSC';

  const toggleUserRevoke = async (userId: string, currentStatus: boolean) => {
    const password = window.prompt(`Enter admin password to ${currentStatus ? 'RESTORE' : 'REVOKE'} access:`);
    if (password !== ADMIN_PASSWORD) {
      if (password !== null) alert("Incorrect password.");
      return;
    }

    if (user) {
      try {
        await setDoc(doc(db, 'users', user.uid), { role: 'admin' }, { merge: true });
      } catch (err) {
        console.error("Error setting admin role: ", err);
      }
    }

    try {
      await setDoc(doc(db, 'users', userId), { isRevoked: !currentStatus }, { merge: true });
      logAction(currentStatus ? 'USER_RESTORED' : 'USER_REVOKED', `Admin changed access for user ${userId}`, userId);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${userId}`);
    }
  };

  // Sync active flights from Firestore
  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'activeFlights'),
      orderBy('index', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => doc.data() as FlightRecord);
      setFlights(data);
      setActiveFlightsLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'activeFlights');
    });

    return () => unsubscribe();
  }, [user]);

  // Sync archived sheets from Firestore
  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'archivedSheets'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => doc.data() as FlightSheet);
      setArchived(data);
      setArchivedLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'archivedSheets');
    });

    return () => unsubscribe();
  }, [user]);

  // Global timer
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Deleting timeout reset
  useEffect(() => {
    if (deletingId) {
      const timeout = setTimeout(() => setDeletingId(null), 3000);
      return () => clearTimeout(timeout);
    }
  }, [deletingId]);

  const addRow = async () => {
    if (!user) return;
    const nextIndex = flights.length > 0 ? Math.max(...flights.map(f => f.index)) + 1 : 1;
    const id = crypto.randomUUID();
    const newFlight: any = {
      id,
      index: nextIndex,
      date: new Date().toLocaleDateString(),
      key: '',
      payingPerson: '',
      secondPerson: '',
      tugReg: '',
      gliderReg: '',
      takeoffTime: null,
      releaseTime: null,
      landingTime: null,
      tugDuration: 0,
      gliderDuration: 0,
      remarks: '',
      tugStatus: 'ready',
      gliderStatus: 'ready',
      status: 'ready',
      launchType: 'tug',
      userId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    try {
      setUndoStack(prev => [...prev, {
        id: crypto.randomUUID(),
        type: 'create',
        description: `Add flight #${nextIndex}`,
        data: { id }
      }]);
      await setDoc(doc(db, 'activeFlights', id), newFlight);
      logAction('FLIGHT_ADDED', `Index ${nextIndex} flight created`, id);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `activeFlights/${id}`);
    }
  };

  const saveCustomRegistration = async (type: 'tug' | 'glider', reg: string) => {
    if (!user || !reg || !reg.trim()) return;
    const cleanReg = reg.trim().toUpperCase();
    
    if (type === 'tug') {
      if (dropdownSettings.tugRegs.includes(cleanReg)) return;
      const updated = [...dropdownSettings.tugRegs, cleanReg];
      try {
        await setDoc(doc(db, 'settings', 'registrations'), {
          ...dropdownSettings,
          tugRegs: updated
        });
        await logAction('ADD_TUG_REG', `Added custom tug registration: ${cleanReg}`);
      } catch (err) {
        console.error("Error saving custom tug reg:", err);
      }
    } else {
      if (dropdownSettings.gliderRegs.includes(cleanReg)) return;
      const updated = [...dropdownSettings.gliderRegs, cleanReg];
      try {
        await setDoc(doc(db, 'settings', 'registrations'), {
          ...dropdownSettings,
          gliderRegs: updated
        });
        await logAction('ADD_GLIDER_REG', `Added custom glider registration: ${cleanReg}`);
      } catch (err) {
        console.error("Error saving custom glider reg:", err);
      }
    }
  };

  const addPilotIfNeeded = async (name: string) => {
    if (!user || !name) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    const currentPilots = dropdownSettings.pilots || [];
    const exists = currentPilots.some((p) => p.toLowerCase() === trimmed.toLowerCase());
    
    if (!exists) {
      const updated = [...currentPilots, trimmed].sort((a, b) => a.localeCompare(b));
      try {
        await setDoc(doc(db, 'settings', 'registrations'), {
          ...dropdownSettings,
          pilots: updated
        });
        await logAction('ADD_PILOT', `Added pilot name: ${trimmed}`);
      } catch (err) {
        console.error("Error saving new pilot name:", err);
      }
    }
  };

  const setLaunchType = async (flightId: string, type: 'tug' | 'winch' | 'self') => {
    if (!user) return;
    if (type === 'winch') {
      const winchReg = 'WINCH';
      // If WINCH is not already in the tug registrations list, add it.
      if (!dropdownSettings.tugRegs.includes(winchReg)) {
        const updated = [...dropdownSettings.tugRegs, winchReg];
        try {
          await setDoc(doc(db, 'settings', 'registrations'), {
            ...dropdownSettings,
            tugRegs: updated
          });
        } catch (err) {
          console.error("Error auto-adding WINCH registration:", err);
        }
      }
      await updateFlight(flightId, { launchType: 'winch', tugReg: winchReg });
    } else if (type === 'self') {
      const selfReg = 'SELF';
      // If SELF is not already in the tug registrations list, add it.
      if (!dropdownSettings.tugRegs.includes(selfReg)) {
        const updated = [...dropdownSettings.tugRegs, selfReg];
        try {
          await setDoc(doc(db, 'settings', 'registrations'), {
            ...dropdownSettings,
            tugRegs: updated
          });
        } catch (err) {
          console.error("Error auto-adding SELF registration:", err);
        }
      }
      await updateFlight(flightId, { launchType: 'self', tugReg: selfReg });
    } else {
      const flight = flights.find(f => f.id === flightId);
      const updates: Partial<FlightRecord> = { launchType: 'tug' };
      if (flight?.tugReg === 'WINCH' || flight?.tugReg === 'SELF') {
        updates.tugReg = '';
      }
      await updateFlight(flightId, updates);
    }
  };

  const updateFlight = async (id: string, updates: Partial<FlightRecord>, skipUndo = false) => {
    if (!user) return;

    if (!skipUndo) {
      const currentFlight = flights.find(f => f.id === id);
      if (currentFlight) {
        const previousFields: Partial<FlightRecord> = {};
        let isSignificant = false;
        let desc = "Edit flight";

        const operationalKeys = [
          'tugStatus', 'gliderStatus', 'status',
          'takeoffTime', 'releaseTime', 'landingTime',
          'tugReg', 'gliderReg', 'key', 'launchType',
          'tugDuration', 'gliderDuration'
        ];

        for (const key of operationalKeys) {
          if (key in updates) {
            const curr = (currentFlight as any)[key];
            const nextVal = (updates as any)[key];
            if (curr !== nextVal) {
              (previousFields as any)[key] = curr;
              isSignificant = true;
            }
          }
        }

        if (isSignificant) {
          if (updates.gliderStatus === 'landed' && currentFlight.gliderStatus !== 'landed') {
            desc = `Land glider ${currentFlight.gliderReg || ''}`;
          } else if (updates.tugStatus === 'landed' && currentFlight.tugStatus !== 'landed') {
            desc = `Land tug ${currentFlight.tugReg || ''}`;
          } else if (updates.status === 'towing' && currentFlight.status !== 'towing') {
            desc = `Launch tug ${currentFlight.tugReg || ''}`;
          } else if (updates.gliderStatus === 'flying' && (currentFlight.launchType === 'winch' || currentFlight.launchType === 'self') && currentFlight.gliderStatus !== 'flying') {
            desc = currentFlight.launchType === 'winch' ? `Launch winch` : `Launch self`;
          } else if ('key' in updates) {
            desc = `Change flight ${currentFlight.index} key`;
          } else if ('tugReg' in updates) {
            desc = `Change flight ${currentFlight.index} tug registration`;
          } else if ('gliderReg' in updates) {
            desc = `Change flight ${currentFlight.index} glider registration`;
          } else if ('takeoffTime' in updates || 'releaseTime' in updates || 'landingTime' in updates) {
            desc = `Adjust times for flight ${currentFlight.index}`;
          }

          setUndoStack(prev => [
            ...prev,
            {
              id: crypto.randomUUID(),
              type: 'update',
              description: desc,
              data: { id, previousFields }
            }
          ]);
        }
      }
    }

    try {
      await setDoc(doc(db, 'activeFlights', id), {
        ...updates,
        updatedAt: serverTimestamp()
      }, { merge: true });
      // Only log significant manual changes or status changes if needed, 
      // but to keep logs clean we log specific actions below.
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `activeFlights/${id}`);
    }
  };

  const handleTimeChange = (id: string, field: 'takeoffTime' | 'releaseTime' | 'landingTime', timeStr: string) => {
    setPendingTime(prev => prev ? { ...prev, id, field, value: timeStr } : { id, field, value: timeStr });
  };

  const adjustPendingTime = (minutes: number) => {
    if (!pendingTime) return;
    const parts = pendingTime.value.split(':').map(Number);
    const hours = parts[0] || 0;
    const mins = parts[1] || 0;
    const date = new Date();
    date.setHours(hours, mins + minutes);
    const newValue = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
    setPendingTime({ ...pendingTime, value: newValue });
  };

  const confirmTimeChange = () => {
    if (!pendingTime) return;
    const { id, field, value, isArchive } = pendingTime;

    if (isArchive) {
      if (!editingArchiveData) return;
      const flight = editingArchiveData.flights.find(f => f.id === id);
      if (!flight) return;

      const currentVal = field === 'takeoffTime' ? flight.takeoffTime : field === 'releaseTime' ? flight.releaseTime : flight.landingTime;
      const baseDateTs = currentVal || flight.takeoffTime || flight.landingTime || flight.releaseTime || (editingArchiveData.date ? new Date(editingArchiveData.date + 'T00:00:00').getTime() : null);
      const newTs = parseTimeToTimestamp(value, baseDateTs);

      updateArchiveFlightField(id, field, newTs);
      setPendingTime(null);
    } else {
      const flight = flights.find(f => f.id === id);
      if (!flight) return;

      const currentVal = field === 'takeoffTime' ? flight.takeoffTime : field === 'releaseTime' ? flight.releaseTime : flight.landingTime;
      const newTs = parseTimeToTimestamp(value, currentVal);
      
      const updates: any = { [field]: newTs };
      
      // Recalculate durations
      const takeoff = field === 'takeoffTime' ? newTs : flight.takeoffTime;
      const release = field === 'releaseTime' ? newTs : flight.releaseTime;
      const landing = field === 'landingTime' ? newTs : flight.landingTime;
      
      if (takeoff && release) {
        updates.tugDuration = Math.max(0, release - takeoff);
      }
      if (takeoff && landing) {
        updates.gliderDuration = Math.max(0, landing - takeoff);
      }
      
      updateFlight(id, updates);
      setPendingTime(null);
    }
  };

  const startTug = (id: string) => {
    const takeoffTime = Date.now();
    updateFlight(id, {
      takeoffTime,
      tugStatus: 'towing',
      gliderStatus: 'flying',
      status: 'towing'
    });
    logAction('TUG_START', `Tug launch started for flight ${id}`, id);
  };

  const startWinchLaunch = (id: string) => {
    const takeoffTime = Date.now();
    updateFlight(id, {
      takeoffTime,
      tugStatus: 'landed',
      gliderStatus: 'flying',
      status: 'released',
      tugDuration: 0
    });
    logAction('WINCH_START', `Winch launch started for flight ${id}`, id);
  };

  const startSelfLaunch = (id: string) => {
    const takeoffTime = Date.now();
    updateFlight(id, {
      takeoffTime,
      tugStatus: 'landed',
      gliderStatus: 'flying',
      status: 'released',
      tugDuration: 0
    });
    logAction('SELF_START', `Self launch started for flight ${id}`, id);
  };

  const stopTug = (id: string) => {
    const flight = flights.find(f => f.id === id);
    if (!flight || !flight.takeoffTime) return;
    const releaseTime = Date.now();
    
    const isGliderLanded = flight.gliderStatus === 'landed';
    
    updateFlight(id, {
      releaseTime,
      tugDuration: releaseTime - flight.takeoffTime,
      tugStatus: 'landed',
      status: isGliderLanded ? 'landed' : 'released'
    });
    logAction('TUG_LAND', `Tug landed for flight ${id}`, id);
  };

  const landGlider = (id: string) => {
    const flight = flights.find(f => f.id === id);
    if (!flight || !flight.takeoffTime) return;

    const confirmMessage = flight.gliderReg 
      ? `Are you sure you want to confirm glider ${flight.gliderReg} has landed?`
      : `Are you sure you want to confirm that the glider registration has landed?`;

    if (!window.confirm(confirmMessage)) return;

    const landingTime = Date.now();
    
    const isTugLanded = flight.tugStatus === 'landed';
    
    updateFlight(id, {
      landingTime,
      gliderDuration: landingTime - flight.takeoffTime,
      gliderStatus: 'landed',
      status: isTugLanded ? 'landed' : (flight.status === 'towing' ? 'towing' : 'released')
    });
    logAction('GLIDER_LAND', `Glider landed for flight ${id}`, id);
  };

  const undoGliderLand = async (id: string) => {
    const flight = flights.find(f => f.id === id);
    if (!flight) return;

    if (!window.confirm("Are you sure you want to undo the landing of this glider? This will put it back in the air.")) {
      return;
    }

    // Determine the status of the flight
    let overallStatus: 'towing' | 'released' | 'ready' = 'released';
    if (flight.launchType === 'tug') {
      if (flight.tugStatus === 'towing') {
        overallStatus = 'towing';
      } else if (flight.tugStatus === 'ready') {
        overallStatus = 'ready';
      }
    }

    await updateFlight(id, {
      landingTime: null as any,
      gliderDuration: null as any,
      gliderStatus: 'flying',
      status: overallStatus
    });

    logAction('GLIDER_UNDO_LAND', `Undone glider landing for flight ${id}`, id);
  };

  const deleteRow = async (id: string) => {
    if (!user) return;
    
    if (deletingId !== id) {
      setDeletingId(id);
      return;
    }

    if (window.confirm('Delete this entry?')) {
      const flightToDelete = flights.find(f => f.id === id);
      if (flightToDelete) {
        setUndoStack(prev => [...prev, {
          id: crypto.randomUUID(),
          type: 'delete',
          description: `Delete flight #${flightToDelete.index}`,
          data: { id: flightToDelete.id, flightData: flightToDelete }
        }]);
      }
      try {
        await deleteDoc(doc(db, 'activeFlights', id));
        logAction('FLIGHT_DELETED', `Active flight deleted`, id);
        setDeletingId(null);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `activeFlights/${id}`);
      }
    }
  };

  const handleUndo = async () => {
    if (undoStack.length === 0) return;
    const nextStack = [...undoStack];
    const lastAction = nextStack.pop();
    if (!lastAction) return;

    try {
      if (lastAction.type === 'create') {
        // Revert addition by deleting the flight document
        await deleteDoc(doc(db, 'activeFlights', lastAction.data.id));
        logAction('UNDO', `Reverted: ${lastAction.description}`, lastAction.data.id);
      } else if (lastAction.type === 'delete') {
        // Revert deletion by recreating the flight document
        if (lastAction.data.flightData) {
          await setDoc(doc(db, 'activeFlights', lastAction.data.id), {
            ...lastAction.data.flightData,
            updatedAt: serverTimestamp()
          });
          logAction('UNDO', `Reverted: ${lastAction.description}`, lastAction.data.id);
        }
      } else if (lastAction.type === 'update') {
        // Revert updates by merging previous fields
        if (lastAction.data.previousFields) {
          await updateFlight(lastAction.data.id, lastAction.data.previousFields, true);
          logAction('UNDO', `Reverted: ${lastAction.description}`, lastAction.data.id);
        }
      }
      setUndoStack(nextStack);
    } catch (error) {
      console.error("Undo action failed:", error);
      alert("Failed to undo last action. Please try again.");
    }
  };

  const [isEditingArchive, setIsEditingArchive] = useState(false);
  const [editingArchiveData, setEditingArchiveData] = useState<FlightSheet | null>(null);

  const startEditingArchive = async () => {
    const password = window.prompt('Enter admin password to edit historical record:');
    if (password === ADMIN_PASSWORD) {
      if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid), {
            uid: user.uid,
            email: user.email || '',
            role: 'admin',
            lastLogin: serverTimestamp()
          }, { merge: true });
        } catch (err) {
          console.error("Error setting admin role: ", err);
        }
      }
      setIsEditingArchive(true);
      setEditingArchiveData(selectedSheet);
    } else if (password !== null) {
      alert('Incorrect password.');
    }
  };

  const saveArchivedSheetEdits = async () => {
    if (!editingArchiveData) return;
    
    try {
      // Recalculate all flight durations
      const updatedFlights = editingArchiveData.flights.map(f => {
        const gliderDuration = (f.landingTime && f.takeoffTime && f.landingTime > f.takeoffTime) 
          ? f.landingTime - f.takeoffTime 
          : (f.gliderDuration || 0);
        const tugDuration = (f.releaseTime && f.takeoffTime && f.releaseTime > f.takeoffTime)
          ? f.releaseTime - f.takeoffTime
          : (f.tugDuration || 0);
        return { ...f, gliderDuration, tugDuration };
      });

      // Strip out any undefined properties so Firestore setDoc won't throw
      const sheetToSave = {
        ...editingArchiveData,
        flights: updatedFlights
      };

      const cleanedSheet = JSON.parse(JSON.stringify(sheetToSave, (key, value) => {
        return value === undefined ? null : value;
      }));

      cleanedSheet.updatedAt = serverTimestamp();

      await setDoc(doc(db, 'archivedSheets', editingArchiveData.id), cleanedSheet, { merge: true });
      
      logAction('ARCHIVE_EDITED', `Admin edited historical record for sheet on ${editingArchiveData.date}`, editingArchiveData.id);
      setSelectedSheet({ ...editingArchiveData, flights: updatedFlights });
      setIsEditingArchive(false);
      setEditingArchiveData(null);
      alert("Changes saved successfully.");
    } catch (error: any) {
      console.error("Error saving archived sheet:", error);
      handleFirestoreError(error, OperationType.UPDATE, `archivedSheets/${editingArchiveData.id}`);
    }
  };

  const updateArchiveFlightField = (flightId: string, field: keyof FlightRecord, value: any) => {
    if (!editingArchiveData) return;
    setEditingArchiveData({
      ...editingArchiveData,
      flights: editingArchiveData.flights.map(f => {
        if (f.id === flightId) {
          const updated = { ...f, [field]: value };
          // If a time changed, recalculate duration
          if (field === 'takeoffTime' || field === 'landingTime') {
            updated.gliderDuration = (updated.landingTime && updated.takeoffTime && updated.landingTime > updated.takeoffTime) 
              ? updated.landingTime - updated.takeoffTime 
              : 0;
            if (updated.landingTime) {
              updated.gliderStatus = 'landed';
            }
          }
          if (field === 'takeoffTime' || field === 'releaseTime') {
            updated.tugDuration = (updated.releaseTime && updated.takeoffTime && updated.releaseTime > updated.takeoffTime)
              ? updated.releaseTime - updated.takeoffTime
              : 0;
            if (updated.releaseTime) {
              updated.tugStatus = 'landed';
            }
          }
          return updated;
        }
        return f;
      })
    });
  };

  const deleteArchivedSheet = async (id: string) => {
    if (!user) return;
    
    const password = window.prompt('Enter admin password to delete record:');
    if (password !== ADMIN_PASSWORD) {
      if (password !== null) alert("Incorrect password.");
      return;
    }

    try {
      await setDoc(doc(db, 'users', user.uid), { role: 'admin' }, { merge: true });
    } catch (err) {
      console.error("Error setting admin role: ", err);
    }

    if (window.confirm('Are you sure you want to delete this archived record?')) {
      try {
        await deleteDoc(doc(db, 'archivedSheets', id));
        logAction('ARCHIVE_DELETED', `Deleted archived sheet ${id}`, id);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `archivedSheets/${id}`);
      }
    }
  };

  const renderFlightRowHtml = (f: FlightRecord, globalIndex: number) => {
    const takeoff = f.takeoffTime || 0;
    const landing = f.landingTime || 0;
    const release = f.releaseTime || 0;
    
    // Glider duration
    const durationMs = (landing > takeoff) ? (landing - takeoff) : f.gliderDuration;
    const totalSec = Math.floor(durationMs / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const durStr = hrs > 0 
      ? `${hrs}h ${mins.toString().padStart(2, '0')}m`
      : `${mins}m ${secs.toString().padStart(2, '0')}s`;

    // Tug duration
    const tugDurationMs = (release > takeoff) ? (release - takeoff) : (f.tugDuration || 0);
    let tugDurStr = '-';
    if (f.tugReg || f.launchType === 'tug') {
      const tSec = Math.floor(tugDurationMs / 1000);
      const tHrs = Math.floor(tSec / 3600);
      const tMins = Math.floor((tSec % 3600) / 60);
      const tSecs = tSec % 60;
      tugDurStr = tHrs > 0 
        ? `${tHrs}h ${tMins.toString().padStart(2, '0')}m`
        : `${tMins}m ${tSecs.toString().padStart(2, '0')}s`;
    }

    return `
      <tr style="border-bottom: 1px solid #e5e7eb;">
        <td style="padding: 10px 12px; text-align: center; color: #6b7280; font-weight: bold; background-color: #f9fafb; font-family: monospace;">${globalIndex + 1}</td>
        <td style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb;">
          ${f.key ? `
            <span style="display: inline-block; padding: 3px 8px; border-radius: 6px; font-weight: bold; font-size: 10px; text-transform: uppercase; font-family: sans-serif; ${
              f.key === 'Mutual' ? 'background-color: #ffedd5; color: #c2410c; border: 1px solid #fed7aa;' :
              f.key === 'Club' ? 'background-color: #dbeafe; color: #1d4ed8; border: 1px solid #bfdbfe;' :
              f.key === 'AEF' ? 'background-color: #f3e8ff; color: #6b21a8; border: 1px solid #e9d5ff;' :
              'background-color: #f3f4f6; color: #374151; border: 1px solid #e5e7eb;'
            }">${f.key}</span>
          ` : '<span style="color: #d1d5db;">-</span>'}
        </td>
        <td style="padding: 10px 12px;">
          <div style="font-weight: bold; color: #1f2937; font-size: 13px;">${f.payingPerson || '-'}</div>
          <div style="font-size: 11px; color: #9ca3af; margin-top: 2px;">${f.secondPerson || '-'}</div>
        </td>
        <td style="padding: 10px 12px; text-align: center; font-weight: bold; color: #4b5563; font-family: monospace; font-size: 13px;">
          ${formatTime(f.takeoffTime) || '-'}
        </td>
        <td style="padding: 10px 12px; text-align: center;">
          <div style="font-weight: bold; font-size: 11px; color: #d97706; font-family: monospace;">${f.tugReg || '-'}</div>
          <div style="font-size: 11px; color: #6b7280; margin-top: 2px; font-family: monospace;">${formatTime(f.releaseTime) || '-'}</div>
        </td>
        <td style="padding: 10px 12px; text-align: center;">
          <div style="font-weight: bold; font-size: 11px; color: #2563eb; font-family: monospace;">${f.gliderReg || '-'}</div>
          <div style="font-size: 11px; color: #6b7280; margin-top: 2px; font-family: monospace;">${formatTime(f.landingTime) || '-'}</div>
        </td>
        <td style="padding: 10px 12px; text-align: center; font-weight: bold; color: #d97706; font-family: monospace; font-size: 13px;">
          ${tugDurStr}
        </td>
        <td style="padding: 10px 12px; text-align: center; font-weight: bold; color: #2563eb; font-family: monospace; font-size: 13px;">
          ${durStr}
        </td>
        <td style="padding: 10px 12px; text-align: center; font-weight: bold; color: #10b981; font-family: monospace; font-size: 13px;">
          ${f.key === 'Mutual' ? `
            <div style="font-size: 11px; color: #059669;">$${(calculateFlightCost(f, dropdownSettings) / 2).toFixed(2)}</div>
            <div style="font-size: 9px; color: #9ca3af; font-weight: normal; margin: 1px 0;">&bull; split &bull;</div>
            <div style="font-size: 11px; color: #059669;">$${(calculateFlightCost(f, dropdownSettings) / 2).toFixed(2)}</div>
          ` : `$${calculateFlightCost(f, dropdownSettings).toFixed(2)}`}
        </td>
        <td style="padding: 10px 12px; font-size: 11px; font-style: italic; color: #6b7280; max-width: 200px; word-break: break-word;">
          ${f.remarks || '-'}
        </td>
      </tr>
    `;
  };

  const exportSheetToPDF = async (sheet: FlightSheet) => {
    setIsExportingPDF(true);
    try {
      const totalAirMs = sheet.flights.reduce((sum, f) => {
        const takeoff = f.takeoffTime || 0;
        const landing = f.landingTime || 0;
        const duration = (landing > takeoff) ? (landing - takeoff) : f.gliderDuration;
        return sum + (duration > 0 ? duration : 0);
      }, 0);
      
      const totalAirSec = Math.floor(totalAirMs / 1000);
      const airHrs = Math.floor(totalAirSec / 3600);
      const airMins = Math.floor((totalAirSec % 3600) / 60);
      const airSecs = totalAirSec % 60;
      const totalAirStr = airHrs > 0 
        ? `${airHrs}h ${airMins}m ${airSecs}s` 
        : `${airMins}m ${airSecs}s`;

      const gliderSummaryObj: { [reg: string]: number } = {};
      const gliderCountObj: { [reg: string]: number } = {};
      sheet.flights.forEach(f => {
        const reg = (f.gliderReg || '').trim();
        if (!reg) return;
        gliderCountObj[reg] = (gliderCountObj[reg] || 0) + 1;
        const takeoff = f.takeoffTime || 0;
        const landing = f.landingTime || 0;
        const duration = (landing > takeoff) ? (landing - takeoff) : (f.gliderDuration || 0);
        if (duration > 0) {
          gliderSummaryObj[reg] = (gliderSummaryObj[reg] || 0) + duration;
        }
      });

      const gliderSummaryRows = Object.entries(gliderSummaryObj).map(([reg, durationMs]) => {
        const totalSec = Math.floor(durationMs / 1000);
        const hrs = Math.floor(totalSec / 3600);
        const mins = Math.floor((totalSec % 3600) / 60);
        const secs = totalSec % 60;
        const durStr = hrs > 0 
          ? `${hrs}h ${mins.toString().padStart(2, '0')}m`
          : `${mins}m ${secs.toString().padStart(2, '0')}s`;
        const count = gliderCountObj[reg] || 0;

        return `
          <div style="background-color: #f0f4ff; border: 1px solid #dbeafe; border-radius: 8px; padding: 4px 8px; display: inline-flex; align-items: center; gap: 6px; margin-right: 6px; margin-bottom: 6px;">
            <span style="font-size: 10px; font-weight: 800; color: #4169E1; font-family: monospace;">${reg}</span>
            <span style="width: 1px; height: 10px; background-color: #d1d5db;"></span>
            <span style="font-size: 11px; font-weight: bold; color: #1f2937; font-family: monospace;">${durStr}</span>
            <span style="width: 1px; height: 10px; background-color: #d1d5db;"></span>
            <span style="font-size: 10px; font-weight: bold; color: #6b7280; font-family: sans-serif;">${count} ${count === 1 ? 'flight' : 'flights'}</span>
          </div>
        `;
      }).join('');

      const tugSummaryObj: { [reg: string]: number } = {};
      const tugCountObj: { [reg: string]: number } = {};
      sheet.flights.forEach(f => {
        const reg = (f.tugReg || '').trim();
        if (!reg || f.launchType === 'winch' || f.launchType === 'self') return;
        tugCountObj[reg] = (tugCountObj[reg] || 0) + 1;
        const takeoff = f.takeoffTime || 0;
        const release = f.releaseTime || 0;
        const duration = (release > takeoff) ? (release - takeoff) : (f.tugDuration || 0);
        if (duration > 0) {
          tugSummaryObj[reg] = (tugSummaryObj[reg] || 0) + duration;
        }
      });

      const tugSummaryRows = Object.entries(tugSummaryObj).map(([reg, durationMs]) => {
        const totalSec = Math.floor(durationMs / 1000);
        const hrs = Math.floor(totalSec / 3600);
        const mins = Math.floor((totalSec % 3600) / 60);
        const secs = totalSec % 60;
        const durStr = hrs > 0 
          ? `${hrs}h ${mins.toString().padStart(2, '0')}m`
          : `${mins}m ${secs.toString().padStart(2, '0')}s`;
        const count = tugCountObj[reg] || 0;

        return `
          <div style="background-color: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; padding: 4px 8px; display: inline-flex; align-items: center; gap: 6px; margin-right: 6px; margin-bottom: 6px;">
            <span style="font-size: 10px; font-weight: 800; color: #e11d48; font-family: monospace;">${reg}</span>
            <span style="width: 1px; height: 10px; background-color: #fda4af;"></span>
            <span style="font-size: 11px; font-weight: bold; color: #1f2937; font-family: monospace;">${durStr}</span>
            <span style="width: 1px; height: 10px; background-color: #fda4af;"></span>
            <span style="font-size: 10px; font-weight: bold; color: #6b7280; font-family: sans-serif;">${count} ${count === 1 ? 'flight' : 'flights'}</span>
          </div>
        `;
      }).join('');

      // Determine page chunks (Page 1 fits up to 4 flights; subsequent pages fit up to 10 flights each)
      const totalFlights = sheet.flights.length;
      const pages: FlightRecord[][] = [];

      if (totalFlights <= 4) {
        pages.push(sheet.flights);
      } else {
        // Page 1 gets up to 4 flights
        pages.push(sheet.flights.slice(0, 4));
        // Next pages get up to 10 flights each
        let index = 4;
        while (index < totalFlights) {
          pages.push(sheet.flights.slice(index, index + 10));
          index += 10;
        }
      }

      const totalPages = pages.length;
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
      });

      const pdfWidth = 297;
      const pdfHeight = 210;
      const margin = 10;
      const printableWidth = pdfWidth - (margin * 2);

      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        const container = document.createElement('div');
        container.style.position = 'fixed';
        container.style.left = '-9999px';
        container.style.top = '-9999px';
        container.style.width = '1120px';
        container.style.height = '792px'; // Match A4 aspect ratio perfectly in landscape at 96 DPI
        container.style.background = '#ffffff';
        container.style.color = '#111827';
        container.className = 'p-10 font-sans';

        const flightChunk = pages[pIdx];
        const chunkFlightsHtml = flightChunk.map((f) => {
          const globalIndex = sheet.flights.findIndex(origFlight => origFlight.id === f.id);
          return renderFlightRowHtml(f, globalIndex);
        }).join('');

        let pageContent = '';
        if (pIdx === 0) {
          // Page 1 with stats and daily times summaries
          pageContent = `
            <div style="border: 3px solid #4169E1; border-radius: 20px; padding: 24px 32px; background: #ffffff; width: 1040px; height: 712px; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; font-family: system-ui, -apple-system, sans-serif;">
              <div>
                <!-- Header -->
                <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e5e7eb; padding-bottom: 12px; margin-bottom: 16px;">
                  <div>
                    <div style="display: flex; align-items: center; gap: 12px;">
                      <span style="font-size: 26px; font-weight: 900; color: #4169E1; letter-spacing: -1px; font-family: sans-serif;">FLIGHT SHEET LOG</span>
                      <span style="font-size: 10px; background-color: #dbeafe; color: #4169E1; font-weight: bold; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase; font-family: sans-serif;">Archived</span>
                      ${totalPages > 1 ? `<span style="font-size: 10px; background-color: #f3f4f6; color: #4b5563; font-weight: bold; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase; font-family: sans-serif;">Page 1 of ${totalPages}</span>` : ''}
                    </div>
                    <p style="font-size: 12px; color: #6b7280; margin: 4px 0 0 0; font-family: sans-serif;">Official daily flight log record and activity tracking report</p>
                  </div>
                  <div style="text-align: right;">
                    <div style="font-size: 10px; text-transform: uppercase; font-weight: bold; color: #9ca3af; letter-spacing: 1px;">Logbook Date</div>
                    <div style="font-size: 22px; font-weight: 900; color: #111827; margin-top: 2px;">${sheet.date}</div>
                  </div>
                </div>

                <!-- Stats Grid -->
                <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-bottom: 16px;">
                  <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 8px; padding: 10px 12px;">
                    <div style="font-size: 9px; text-transform: uppercase; font-weight: bold; color: #9ca3af;">Total Flights</div>
                    <div style="font-size: 18px; font-weight: 900; color: #1f2937; margin-top: 2px;">${sheet.flights.length}</div>
                  </div>
                  <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 8px; padding: 10px 12px;">
                    <div style="font-size: 9px; text-transform: uppercase; font-weight: bold; color: #9ca3af;">Tug Launches</div>
                    <div style="font-size: 18px; font-weight: 900; color: #1f2937; margin-top: 2px;">
                      ${sheet.flights.filter(f => f.launchType === 'tug' || f.tugReg).length}
                    </div>
                  </div>
                  <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 8px; padding: 10px 12px;">
                    <div style="font-size: 9px; text-transform: uppercase; font-weight: bold; color: #9ca3af;">Winch Launches</div>
                    <div style="font-size: 18px; font-weight: 900; color: #1f2937; margin-top: 2px;">
                      ${sheet.flights.filter(f => f.launchType === 'winch' && !f.tugReg).length}
                    </div>
                  </div>
                  <div style="background-color: #f9fafb; border: 1px solid #f3f4f6; border-radius: 8px; padding: 10px 12px;">
                    <div style="font-size: 9px; text-transform: uppercase; font-weight: bold; color: #9ca3af;">Total Glider Duration</div>
                    <div style="font-size: 18px; font-weight: 900; color: #4169E1; margin-top: 2px;">${totalAirStr}</div>
                  </div>
                  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 10px 12px;">
                    <div style="font-size: 9px; text-transform: uppercase; font-weight: bold; color: #15803d;">Total Sheet Cost</div>
                    <div style="font-size: 18px; font-weight: 900; color: #16a34a; margin-top: 2px;">
                      $${sheet.flights.reduce((sum, f) => sum + calculateFlightCost(f, dropdownSettings), 0).toFixed(2)}
                    </div>
                  </div>
                </div>

                <!-- Utilization Summaries Grid -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px;">
                  <div>
                    <div style="font-size: 10px; text-transform: uppercase; font-weight: bold; color: #9ca3af; margin-bottom: 6px; font-family: sans-serif; letter-spacing: 0.5px;">Glider Daily Times Summary</div>
                    <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                      ${gliderSummaryRows || '<span style="font-size: 11px; color: #9ca3af; font-style: italic;">No glider flights logged today.</span>'}
                    </div>
                  </div>
                  <div>
                    <div style="font-size: 10px; text-transform: uppercase; font-weight: bold; color: #9ca3af; margin-bottom: 6px; font-family: sans-serif; letter-spacing: 0.5px;">Tug Daily Times Summary</div>
                    <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                      ${tugSummaryRows || '<span style="font-size: 11px; color: #9ca3af; font-style: italic;">No tug flights logged today.</span>'}
                    </div>
                  </div>
                </div>

                <!-- Table -->
                <div style="border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden; background: #ffffff; margin-bottom: 16px;">
                  <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 12px;">
                    <thead>
                      <tr style="background-color: #f8f9fa; border-bottom: 2px solid #e5e7eb; font-size: 10px; text-transform: uppercase; font-weight: bold; color: #4b5563;">
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 40px;">#</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 80px;">Key</th>
                        <th style="padding: 10px 12px; border-right: 1px solid #e5e7eb;">Details & Crew</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 90px;">Takeoff</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 130px;">Tug Land</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 135px;">Glider / Land</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 85px;">Tug Dur</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 85px;">Glider Dur</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 85px;">Cost</th>
                        <th style="padding: 10px 12px;">Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${chunkFlightsHtml}
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- Footer -->
              <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #9ca3af; border-top: 1px solid #f3f4f6; padding-top: 12px; font-family: sans-serif; margin-top: auto;">
                <div>Generated via Flight Operations Board</div>
                <div>Page 1 of ${totalPages} &bull; ${sheet.flights.length} flights</div>
                <div>Printed at ${new Date().toLocaleString()}</div>
              </div>
            </div>
          `;
        } else {
          // Page 2, 3 etc. (Lighter page for spillover flights)
          pageContent = `
            <div style="border: 3px solid #4169E1; border-radius: 20px; padding: 24px 32px; background: #ffffff; width: 1040px; height: 712px; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; font-family: system-ui, -apple-system, sans-serif;">
              <div>
                <!-- Header -->
                <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e5e7eb; padding-bottom: 12px; margin-bottom: 16px;">
                  <div>
                    <div style="display: flex; align-items: center; gap: 12px;">
                      <span style="font-size: 20px; font-weight: 900; color: #4169E1; letter-spacing: -0.5px; font-family: sans-serif;">FLIGHT SHEET LOG (Continued)</span>
                      <span style="font-size: 9px; background-color: #e0f2fe; color: #0369a1; font-weight: bold; padding: 3px 8px; border-radius: 9999px; text-transform: uppercase; font-family: sans-serif;">Page ${pIdx + 1} of ${totalPages}</span>
                    </div>
                    <p style="font-size: 11px; color: #6b7280; margin: 4px 0 0 0; font-family: sans-serif;">Official daily flight log record (Continued)</p>
                  </div>
                  <div style="text-align: right;">
                    <div style="font-size: 10px; text-transform: uppercase; font-weight: bold; color: #9ca3af;">Logbook Date</div>
                    <div style="font-size: 16px; font-weight: 900; color: #111827; margin-top: 1px;">${sheet.date}</div>
                  </div>
                </div>

                <!-- Table -->
                <div style="border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden; background: #ffffff; margin-bottom: 16px;">
                  <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 12px;">
                    <thead>
                      <tr style="background-color: #f8f9fa; border-bottom: 2px solid #e5e7eb; font-size: 10px; text-transform: uppercase; font-weight: bold; color: #4b5563;">
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 40px;">#</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 80px;">Key</th>
                        <th style="padding: 10px 12px; border-right: 1px solid #e5e7eb;">Details & Crew</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 90px;">Takeoff</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 130px;">Tug Land</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 135px;">Glider / Land</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 85px;">Tug Dur</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 85px;">Glider Dur</th>
                        <th style="padding: 10px 12px; text-align: center; border-right: 1px solid #e5e7eb; width: 85px;">Cost</th>
                        <th style="padding: 10px 12px;">Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${chunkFlightsHtml}
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- Footer -->
              <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #9ca3af; border-top: 1px solid #f3f4f6; padding-top: 12px; font-family: sans-serif; margin-top: auto;">
                <div>Generated via Flight Operations Board</div>
                <div style="font-weight: bold; color: #4b5563;">Page ${pIdx + 1} of ${totalPages}</div>
                <div>Printed at ${new Date().toLocaleString()}</div>
              </div>
            </div>
          `;
        }

        container.innerHTML = pageContent;
        document.body.appendChild(container);

        const canvas = await html2canvas(container, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff'
        });

        document.body.removeChild(container);

        if (pIdx > 0) {
          pdf.addPage();
        }

        const imgData = canvas.toDataURL('image/png');
        const printableHeight = (canvas.height * printableWidth) / canvas.width;
        const x = margin;
        const y = (printableHeight < (pdfHeight - (margin * 2)))
          ? margin + ((pdfHeight - (margin * 2) - printableHeight) / 2)
          : margin;

        pdf.addImage(imgData, 'PNG', x, y, printableWidth, printableHeight);
      }

      pdf.save(`flight-sheet-${sheet.date}.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsExportingPDF(false);
    }
  };

  const openAdminPanel = async () => {
    const password = window.prompt('Enter admin password:');
    if (password === ADMIN_PASSWORD) {
      if (user) {
        try {
          await setDoc(doc(db, 'users', user.uid), { role: 'admin' }, { merge: true });
          await logAction('ADMIN_UPGRADE', `User verified admin password and was upgraded to admin role: ${user.email}`);
        } catch (err) {
          console.error("Error setting admin role: ", err);
        }
      }
      setView('admin');
    } else if (password !== null) {
      alert('Incorrect password.');
    }
  };

  const computeGliderSummary = (flightsList: FlightRecord[]) => {
    const summary: { [reg: string]: number } = {};
    flightsList.forEach(f => {
      const reg = (f.gliderReg || '').trim();
      if (!reg) return;
      const takeoff = f.takeoffTime || 0;
      const landing = f.landingTime || 0;
      const duration = (landing > takeoff) ? (landing - takeoff) : (f.gliderDuration || 0);
      if (duration > 0) {
        summary[reg] = (summary[reg] || 0) + duration;
      }
    });
    return summary;
  };

  const computeGliderFlightCount = (flightsList: FlightRecord[]) => {
    const counts: { [reg: string]: number } = {};
    flightsList.forEach(f => {
      const reg = (f.gliderReg || '').trim();
      if (!reg) return;
      counts[reg] = (counts[reg] || 0) + 1;
    });
    return counts;
  };

  const computeTugSummary = (flightsList: FlightRecord[]) => {
    const summary: { [reg: string]: number } = {};
    flightsList.forEach(f => {
      const reg = (f.tugReg || '').trim();
      if (!reg || f.launchType === 'winch' || f.launchType === 'self') return;
      const takeoff = f.takeoffTime || 0;
      const release = f.releaseTime || 0;
      const duration = (release > takeoff) ? (release - takeoff) : (f.tugDuration || 0);
      if (duration > 0) {
        summary[reg] = (summary[reg] || 0) + duration;
      }
    });
    return summary;
  };

  const computeTugFlightCount = (flightsList: FlightRecord[]) => {
    const counts: { [reg: string]: number } = {};
    flightsList.forEach(f => {
      const reg = (f.tugReg || '').trim();
      if (!reg || f.launchType === 'winch' || f.launchType === 'self') return;
      counts[reg] = (counts[reg] || 0) + 1;
    });
    return counts;
  };

  const formatDurationText = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return `${hrs}h ${mins.toString().padStart(2, '0')}m`;
    }
    return `${mins}m ${secs.toString().padStart(2, '0')}s`;
  };

  const archiveSheet = async () => {
    if (!user) return;
    if (flights.length === 0 || (flights.length === 1 && !flights[0].payingPerson && !flights[0].gliderReg)) {
       alert("Cannot archive an empty sheet.");
       return;
    }
    setShowFinaliseModal(true);
  };

  const confirmArchiveSheet = async () => {
    if (!user) return;
    const sheetId = crypto.randomUUID();
    const newSheet: any = {
      id: sheetId,
      date: new Date().toLocaleDateString(),
      flights: [...flights],
      userId: user.uid,
      createdAt: serverTimestamp()
    };

    try {
      // 1. Add to archive
      await setDoc(doc(db, 'archivedSheets', sheetId), newSheet);
      logAction('SHEET_ARCHIVED', `Archived sheet with ${flights.length} flights`, sheetId);
      
      // 2. Clear active flights from Firestore
      const deletePromises = flights.map(f => deleteDoc(doc(db, 'activeFlights', f.id)));
      await Promise.all(deletePromises);

      // 3. Add initial empty row
      const nextId = crypto.randomUUID();
      await setDoc(doc(db, 'activeFlights', nextId), {
        id: nextId,
        index: 1,
        date: new Date().toLocaleDateString(),
        key: '',
        payingPerson: '',
        secondPerson: '',
        tugReg: '',
        gliderReg: '',
        takeoffTime: null,
        releaseTime: null,
        landingTime: null,
        tugDuration: 0,
        gliderDuration: 0,
        remarks: '',
        tugStatus: 'ready',
        gliderStatus: 'ready',
        status: 'ready',
        launchType: 'tug',
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      setShowFinaliseModal(false);
      alert("Sheet successfully archived.");
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'archive-process');
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F0F1F3] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#4169E1]"></div>
          <p className="text-gray-500 font-bold font-mono text-xs uppercase tracking-widest">Initialising Cloud Sync...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F0F1F3] flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-gray-200 overflow-hidden"
        >
          <div className="p-8 space-y-8">
            <div className="flex flex-col items-center gap-4">
              <img 
                src={gscLogo} 
                onError={(e) => {
                  e.currentTarget.src = ORIGINAL_GSC_LOGO_URL;
                }}
                alt="Grampians Soaring Club Logo" 
                className="w-24 h-24 object-contain shadow-md rounded-full bg-white" 
                referrerPolicy="no-referrer"
              />
              <div className="text-center">
                <h1 style={{ fontFamily: 'Arial', fontWeight: 'normal', fontSize: '25px' }} className="tracking-tighter text-[#4169E1] uppercase">Grampians Soaring Club</h1>
                <p className="text-gray-400 font-bold font-mono text-[10px] uppercase tracking-widest mt-1">Digital Flight Log</p>
              </div>
            </div>

            <div className="space-y-4">
              <p className="text-sm text-gray-500 text-center px-4 leading-relaxed">
                Connect your account to sync flight logs across all your devices in real-time.
              </p>
              
              <button 
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-3 bg-white border border-gray-200 text-gray-700 py-4 rounded-2xl font-bold hover:bg-gray-50 transition-all shadow-sm active:scale-[0.98]"
              >
                <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
                SIGN IN WITH GOOGLE
              </button>
            </div>
            
            <div className="pt-4 flex items-center justify-center gap-4 text-[9px] font-bold text-gray-300 uppercase tracking-widest">
              <span className="w-8 h-px bg-gray-100"></span>
              Secure Cloud Processing
              <span className="w-8 h-px bg-gray-100"></span>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  const sortedFlights = [...flights].sort((a, b) => {
    const aIsTop = a.tugStatus !== 'landed';
    const bIsTop = b.tugStatus !== 'landed';

    if (aIsTop && !bIsTop) return -1;
    if (!aIsTop && bIsTop) return 1;

    if (aIsTop && bIsTop) {
      // For flights at the top, we want newly added ones at the very top (index descending)
      return b.index - a.index;
    }

    // For flights at the bottom (where the tow/launch has landed/completed),
    // we want them in order of when they were added to the sheet (index ascending)
    return a.index - b.index;
  });

  return (
    <div className="min-h-screen bg-[#F0F1F3] flex flex-col font-sans">
      {/* App Header */}
      <header className="bg-white border-b border-gray-200 px-3 md:px-6 py-2.5 flex flex-col lg:flex-row lg:flex-wrap xl:flex-nowrap justify-between items-center gap-3.5 shadow-sm sticky top-0 z-50">
        <div className="flex items-center justify-between w-full lg:w-auto gap-2">
          <div className="flex items-center gap-2 sm:gap-3">
            <img 
              src={gscLogo} 
              onError={(e) => {
                e.currentTarget.src = ORIGINAL_GSC_LOGO_URL;
              }}
              alt="Grampians Soaring Club Logo" 
              className="w-10 h-10 sm:w-12 sm:h-12 object-contain shrink-0 bg-transparent" 
              referrerPolicy="no-referrer"
            />
            <h1 className="font-sans font-bold text-sm sm:text-base md:text-lg lg:text-xl text-[#4169E1] tracking-tight uppercase">
              Grampians Soaring Club
            </h1>
          </div>
          
          <div className="lg:hidden flex flex-col items-end shrink-0">
            <span className="text-[8px] text-gray-400 font-mono font-bold uppercase tracking-widest leading-none">Local Time</span>
            <span className="text-xs font-mono font-bold text-gray-700 mt-0.5">
              {new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
            </span>
          </div>
        </div>

        {/* Live Weather Header Component */}
        {weather && (
          <div className="flex items-center justify-between gap-3 sm:gap-6 px-3.5 py-1.5 sm:py-2 bg-blue-50/45 rounded-2xl border border-blue-100/40 shadow-inner w-full lg:w-auto lg:px-6">
            <div className="flex items-center gap-2">
              <Thermometer size={16} className="text-[#4169E1] shrink-0" />
              <div className="flex flex-col">
                <span className="text-sm sm:text-base md:text-lg font-black text-gray-800 leading-none">{Math.round(weather.temperature_2m)}°C</span>
                <span className="text-[8px] text-gray-400 uppercase font-bold tracking-tight">Temp</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Wind size={16} className="text-[#4169E1] shrink-0" />
              <div className="flex flex-col">
                <div className="flex items-center gap-1">
                  <span className="text-sm sm:text-base md:text-lg font-black text-gray-800 leading-none">{Math.round(weather.wind_speed_10m)}</span>
                  <span className="text-[8px] text-gray-400 font-bold">KT</span>
                  <div 
                    className="w-2.5 h-2.5 border-t-2 border-[#4169E1] rounded-full opacity-60 transition-transform duration-700 shrink-0"
                    style={{ transform: `rotate(${weather.wind_direction_10m}deg)` }}
                  ></div>
                </div>
                <span className="text-[8px] text-gray-400 uppercase font-bold tracking-tight">Wind</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Droplets size={16} className="text-[#4169E1] shrink-0" />
              <div className="flex flex-col">
                <span className="text-sm sm:text-base md:text-lg font-black text-gray-800 leading-none">{weather.relative_humidity_2m}%</span>
                <span className="text-[8px] text-gray-400 uppercase font-bold tracking-tight">Hum</span>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2.5 border-l border-blue-200/30 pl-4 lg:pl-6">
              <div className="p-1.5 bg-white rounded-lg shadow-xs">
                {weather.weather_code < 3 ? <Sun size={16} className="text-yellow-500" /> : 
                 weather.weather_code < 50 ? <Cloud size={16} className="text-blue-400" /> : 
                 <CloudRain size={16} className="text-blue-600" />}
              </div>
              <div className="flex flex-col">
                <span className="text-[9px] font-bold text-gray-800 uppercase tracking-tighter w-24 leading-tight truncate">
                  {weather.weather_code === 0 ? 'Clear Sky' : 
                   weather.weather_code <= 3 ? 'Partly Cloudy' : 
                   weather.weather_code <= 48 ? 'Foggy Sky' : 'Rain/Showers'}
                </span>
                <span className="text-[8px] text-[#4169E1] font-bold uppercase leading-none mt-0.5">YARA Station</span>
              </div>
            </div>
          </div>
        )}
        
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between w-full xl:w-auto gap-2.5">
          {/* Tabs & Controls group */}
          <div className="flex items-center justify-between sm:justify-start gap-2 flex-1 sm:flex-initial">
            <nav className="flex bg-gray-100 p-1 rounded-xl flex-1 sm:flex-initial">
              <button 
                onClick={() => setView('sheet')}
                className={`flex-1 sm:flex-initial px-3.5 md:px-5 py-1.5 md:py-2 rounded-lg text-[10px] sm:text-xs font-bold transition-all ${view === 'sheet' ? 'bg-white text-[#4169E1] shadow-xs' : 'text-gray-500 hover:text-gray-700'}`}
              >
                SHEET
              </button>
              <button 
                onClick={() => setView('archived')}
                className={`flex-1 sm:flex-initial px-3.5 md:px-5 py-1.5 md:py-2 rounded-lg text-[10px] sm:text-xs font-bold transition-all ${view === 'archived' ? 'bg-white text-[#4169E1] shadow-xs' : 'text-gray-500 hover:text-gray-700'}`}
              >
                ARCHIVED
              </button>
            </nav>

            <div className="flex items-center gap-1">
              <button 
                onClick={openAdminPanel}
                className={`p-2 rounded-lg transition-colors ${view === 'admin' ? 'bg-white text-[#4169E1] shadow-xs' : 'text-gray-400 hover:text-[#4169E1] hover:bg-white/50'}`}
                title="Admin Panel"
              >
                <Shield size={18} />
              </button>

              <button 
                onClick={logout}
                className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                title="Sign Out"
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>

          <div className="hidden lg:flex flex-col items-end min-w-[80px]">
            <span className="text-[10px] text-gray-400 font-mono font-bold uppercase tracking-widest">Local Time</span>
            <span className="text-sm font-mono font-bold text-gray-700">
              {new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
            </span>
          </div>

          {/* Action buttons (Grid on mobile, flex on sm+) */}
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">


            <button 
              onClick={async () => {
                if (window.confirm("Are you sure you want to add a new flight entry?")) {
                  await addRow();
                  setView('sheet');
                }
              }}
              className="flex items-center justify-center gap-1.5 bg-[#4169E1] hover:bg-[#3152be] text-white px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[10px] sm:text-xs font-bold transition-all shadow-xs whitespace-nowrap"
            >
              <Plus size={14} className="shrink-0" />
              <span>ADD FLIGHT</span>
            </button>

            <button 
              onClick={archiveSheet}
              className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-[10px] sm:text-xs font-bold transition-all shadow-xs whitespace-nowrap"
            >
              <CheckCircle2 size={14} className="shrink-0" />
              <span>FINALISE DAY</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 p-4 md:p-6 pb-24 sm:pb-6">
        {view === 'sheet' ? (
          <div className="space-y-4">
            {/* Controls Bar */}
            <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-gray-200">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-gray-800">Daily Flight Sheet</h2>
                <div className="flex items-center gap-2 text-[10px] sm:text-xs text-gray-500 font-medium">
                  <Calendar size={10} />
                  {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                </div>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[9px] font-mono font-bold text-gray-400 uppercase tracking-widest leading-none">Est. Total Cost</span>
                <span className="text-sm font-black text-emerald-600 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl mt-1 font-mono">
                  ${flights.reduce((sum, f) => sum + calculateFlightCost(f, dropdownSettings), 0).toFixed(2)}
                </span>
              </div>
            </div>

            {/* Desktop Table View */}
            <div className="hidden xl:block bg-white rounded-xl shadow-xl border border-gray-200 overflow-hidden">
              <div className="overflow-x-auto min-w-full">
                <table className="w-full text-sm">
                  <thead className="bg-[#f8f9fa] border-b-2 border-gray-200">
                    <tr className="text-[10px] uppercase tracking-wider font-bold text-gray-500 font-mono">
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-12">#</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-24">Key</th>
                      <th className="px-4 py-4 text-left border-r border-gray-100 w-56">Paying Person (Solo, AEF, Trainee)</th>
                      <th className="px-4 py-4 text-left border-r border-gray-100 w-56">Second Person (Instructor, Pass)</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-24">Tug Reg</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-32">Tug Dur</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-24">Glider Reg</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-24">Take Off</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-32">Landing Time</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-24">Glider Dur</th>
                      <th className="px-3 py-4 text-center border-r border-gray-100 w-24">Cost</th>
                      <th className="px-4 py-4 text-left border-r border-gray-100">Remarks</th>
                      <th className="px-3 py-4 text-center w-16"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {sortedFlights.map((flight, rIndex) => {
                      const currentTugDuration = flight.tugStatus === 'towing' ? now - (flight.takeoffTime || 0) : flight.tugDuration;
                      const currentGliderDuration = flight.takeoffTime && flight.gliderStatus !== 'landed' ? now - flight.takeoffTime : flight.gliderDuration;
                      const isLockActive = flight.launchType === 'tug' && flight.takeoffTime !== null && flight.tugStatus !== 'landed';
                      
                      return (
                        <tr key={flight.id} className={`hover:bg-blue-50/20 transition-colors ${flight.tugStatus === 'towing' ? 'bg-red-50/30' : flight.tugStatus === 'landed' && flight.gliderStatus === 'flying' ? 'bg-amber-50/20' : ''}`}>
                          <td className="px-3 py-3 text-center font-mono font-bold text-gray-400 border-r border-gray-100">
                            <div className="flex items-center justify-center gap-1">
                              {isLockActive && (
                                <Lock size={10} className="text-red-500 animate-pulse" title="Locked Active at Top" />
                              )}
                              <span>{rIndex + 1}</span>
                            </div>
                          </td>
                          <td className="px-2 py-3 border-r border-gray-100">
                            <div className="relative group">
                              <select 
                                value={flight.key}
                                onChange={(e) => updateFlight(flight.id, { key: e.target.value as FlightKey })}
                                className={`w-full py-1 pl-2 pr-6 text-xs text-center font-bold uppercase cursor-pointer rounded transition-all appearance-none focus:ring-1 focus:ring-[#4169E1] focus:border-[#4169E1] ${
                                  !flight.key 
                                    ? 'bg-slate-100 border border-slate-300 text-gray-500 hover:bg-slate-200' 
                                    : 'bg-transparent border border-transparent text-[#4169E1]'
                                }`}
                              >
                                <option value="">SELECT KEY...</option>
                                <option value="Club">Club</option>
                                <option value="Mutual">Mutual</option>
                                <option value="AEF">AEF</option>
                                <option value="Other">Other</option>
                              </select>
                              <div className="absolute inset-y-0 right-1 flex items-center pointer-events-none text-blue-400 group-hover:text-[#4169E1] transition-colors">
                                <ChevronDown size={12} />
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 border-r border-gray-100">
                            <PilotSelect
                              value={flight.payingPerson}
                              onChange={(val) => updateFlight(flight.id, { payingPerson: val })}
                              onBlur={(val) => addPilotIfNeeded(val)}
                              options={dropdownSettings.pilots || []}
                              placeholder="Pilot (Solo/AEF/Trainee)..."
                              className={`w-full rounded-lg px-2.5 py-1 text-xs font-bold transition-all focus:bg-white focus:border-[#4169E1] focus:ring-1 focus:ring-[#4169E1] outline-none ${
                                !flight.payingPerson 
                                  ? 'bg-slate-100 border border-slate-300 text-gray-900 placeholder:text-gray-500 hover:bg-slate-200/50' 
                                  : 'bg-transparent border border-transparent text-gray-800'
                              }`}
                            />
                          </td>
                          <td className="px-3 py-3 border-r border-gray-100">
                            <PilotSelect
                              value={flight.secondPerson}
                              onChange={(val) => updateFlight(flight.id, { secondPerson: val })}
                              onBlur={(val) => addPilotIfNeeded(val)}
                              options={dropdownSettings.pilots || []}
                              placeholder="Second (Instructor/Pass)..."
                              className={`w-full rounded-lg px-2.5 py-1 text-xs font-bold transition-all focus:bg-white focus:border-[#4169E1] focus:ring-1 focus:ring-[#4169E1] outline-none ${
                                !flight.secondPerson 
                                  ? 'bg-slate-100 border border-slate-300 text-gray-900 placeholder:text-gray-500 hover:bg-slate-200/50' 
                                  : 'bg-transparent border border-transparent text-gray-800'
                              }`}
                            />
                          </td>
                          <td className="px-2 py-3 border-r border-gray-100 group/reg">
                            <RegistrationSelect
                              value={flight.tugReg}
                              onChange={(val) => updateFlight(flight.id, { tugReg: val })}
                              options={dropdownSettings.tugRegs}
                              placeholder="TUG"
                              selectClassName="bg-gray-50/50 hover:bg-gray-100 focus:bg-white text-gray-700"
                              onSaveCustomReg={(val) => saveCustomRegistration('tug', val)}
                            />
                          </td>
                          <td className="px-3 py-3 border-r border-gray-100 text-center">
                            <div className="flex flex-col items-center gap-2">
                              {/* Launch Type Toggle */}
                              <div className="flex bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                                <button 
                                  onClick={() => setLaunchType(flight.id, 'tug')}
                                  disabled={flight.status !== 'ready'}
                                  className={`px-2 py-0.5 rounded-md text-[8px] font-bold transition-all ${flight.launchType === 'tug' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400'}`}
                                >
                                  TUG
                                </button>
                                <button 
                                  onClick={() => setLaunchType(flight.id, 'winch')}
                                  disabled={flight.status !== 'ready'}
                                  className={`px-2 py-0.5 rounded-md text-[8px] font-bold transition-all ${flight.launchType === 'winch' ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-400'}`}
                                >
                                  WINCH
                                </button>
                                <button 
                                  onClick={() => setLaunchType(flight.id, 'self')}
                                  disabled={flight.status !== 'ready'}
                                  className={`px-2 py-0.5 rounded-md text-[8px] font-bold transition-all ${flight.launchType === 'self' ? 'bg-white text-purple-600 shadow-sm' : 'text-gray-400'}`}
                                >
                                  SELF
                                </button>
                              </div>

                              <div className="flex flex-col items-center gap-1">
                                {flight.launchType === 'tug' ? (
                                  <>
                                    <div className={flight.tugStatus === 'towing' ? 'text-red-600' : 'text-amber-600'}>
                                      <Duration ms={currentTugDuration} className="text-lg" />
                                    </div>
                                    {flight.tugStatus === 'ready' ? (
                                      <button onClick={() => startTug(flight.id)} className="bg-emerald-50 text-emerald-600 border border-emerald-200 px-2 py-0.5 rounded text-[10px] font-bold hover:bg-emerald-100">START TUG</button>
                                    ) : flight.tugStatus === 'towing' ? (
                                      <button onClick={() => stopTug(flight.id)} className="bg-red-50 text-red-600 border border-red-200 px-2 py-0.5 rounded text-[10px] font-bold animate-pulse hover:bg-red-100">LAND</button>
                                    ) : (
                                      <div className="flex flex-col items-center gap-1">
                                        <div className="text-[10.5px] uppercase text-gray-550 font-black tracking-wider leading-none">TUG LANDED</div>
                                        <button 
                                          onClick={() => setPendingTime({ 
                                            id: flight.id, 
                                            field: 'releaseTime', 
                                            value: formatTime(flight.releaseTime) || new Date().toTimeString().substring(0, 5) 
                                          })}
                                          className="px-2 py-0.5 rounded hover:bg-amber-100/50 text-[10px] font-mono font-bold text-amber-600 transition-colors cursor-pointer"
                                          title="Click to edit release time"
                                        >
                                          {formatTime(flight.releaseTime) || '--:--'}
                                        </button>
                                      </div>
                                    )}
                                  </>
                                ) : flight.launchType === 'winch' ? (
                                  <>
                                    <div className="text-[10px] font-bold text-orange-500 uppercase tracking-widest">WINCH LAUNCH</div>
                                    {flight.status === 'ready' ? (
                                      <button onClick={() => startWinchLaunch(flight.id)} className="bg-orange-50 text-orange-600 border border-orange-200 px-3 py-1 rounded-full text-[10px] font-bold hover:bg-orange-100 shadow-sm">START FLIGHT</button>
                                    ) : (
                                      <div className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">LAUNCHED</div>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <div className="text-[10px] font-bold text-purple-500 uppercase tracking-widest">SELF LAUNCH</div>
                                    {flight.status === 'ready' ? (
                                      <button onClick={() => startSelfLaunch(flight.id)} className="bg-purple-50 text-purple-600 border border-purple-200 px-3 py-1 rounded-full text-[10px] font-bold hover:bg-purple-100 shadow-sm">START FLIGHT</button>
                                    ) : (
                                      <div className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">LAUNCHED</div>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-3 border-r border-gray-100 group/reg">
                            <RegistrationSelect
                              value={flight.gliderReg}
                              onChange={(val) => updateFlight(flight.id, { gliderReg: val })}
                              options={dropdownSettings.gliderRegs}
                              placeholder="REG"
                              selectClassName="bg-blue-50/50 hover:bg-blue-100/50 focus:bg-blue-50 text-blue-600"
                              onSaveCustomReg={(val) => saveCustomRegistration('glider', val)}
                            />
                          </td>
                          <td className="px-2 py-3 border-r border-gray-100 text-center font-mono font-bold text-gray-600">
                            <button
                              onClick={() => setPendingTime({ 
                                id: flight.id, 
                                field: 'takeoffTime', 
                                value: formatTime(flight.takeoffTime) || new Date().toTimeString().substring(0, 5) 
                              })}
                              className="px-2 py-1 rounded hover:bg-gray-100 text-sm font-mono font-bold text-gray-600 transition-colors w-full text-center cursor-pointer"
                              title="Click to edit takeoff time"
                            >
                              {formatTime(flight.takeoffTime) || '--:--'}
                            </button>
                          </td>
                          <td className="px-3 py-3 border-r border-gray-100 text-center">
                            {flight.gliderStatus === 'landed' ? (
                              <div className="flex flex-col items-center gap-1">
                                <button
                                  onClick={() => setPendingTime({ 
                                    id: flight.id, 
                                    field: 'landingTime', 
                                    value: formatTime(flight.landingTime) || new Date().toTimeString().substring(0, 5) 
                                  })}
                                  className="px-2 py-1 rounded hover:bg-blue-50 text-sm font-mono font-bold text-blue-600 transition-colors w-full text-center cursor-pointer"
                                  title="Click to edit landing time"
                                >
                                  {formatTime(flight.landingTime) || '--:--'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => undoGliderLand(flight.id)}
                                  className="text-[9px] text-amber-600 hover:text-amber-800 font-extrabold tracking-wide hover:underline uppercase transition-colors pointer-events-auto cursor-pointer"
                                  title="Un-land this glider"
                                >
                                  Undo Land
                                </button>
                              </div>
                            ) : (
                              <button disabled={!flight.takeoffTime} onClick={() => landGlider(flight.id)} className="bg-blue-50 text-blue-600 border border-blue-200 px-2 py-1 rounded text-[10px] font-bold hover:bg-blue-100 disabled:opacity-30 disabled:cursor-not-allowed">GLIDER LAND</button>
                            )}
                          </td>
                          <td className="px-2 py-3 border-r border-gray-100 text-center text-blue-600">
                            <Duration ms={currentGliderDuration} className="text-lg" />
                          </td>
                          <td className="px-2 py-3 border-r border-gray-100 text-center text-emerald-600 font-bold font-mono">
                            {flight.key === 'Mutual' ? (
                              <div className="leading-tight flex flex-col items-center justify-center">
                                <span className="text-emerald-600">${(calculateFlightCost(flight, dropdownSettings) / 2).toFixed(2)}</span>
                                <span className="text-[9px] text-gray-300 font-normal my-0.5 border-t border-gray-100 w-10 block"></span>
                                <span className="text-emerald-600">${(calculateFlightCost(flight, dropdownSettings) / 2).toFixed(2)}</span>
                              </div>
                            ) : (
                              `$${calculateFlightCost(flight, dropdownSettings).toFixed(2)}`
                            )}
                          </td>
                          <td className="px-3 py-3 border-r border-gray-100">
                            <button
                              onClick={() => {
                                setActiveRemarksFlightId(flight.id);
                                setRemarksInputText(flight.remarks || '');
                              }}
                              className={`w-full text-left rounded-lg px-2.5 py-1.5 text-xs font-semibold italic transition-all border ${
                                !flight.remarks 
                                  ? 'bg-slate-50 hover:bg-slate-100 text-gray-400 border-slate-200' 
                                  : 'bg-blue-50/45 hover:bg-blue-50 text-[#4169E1] border-blue-200/50'
                              } flex items-center justify-between gap-1`}
                            >
                              <span className="truncate max-w-[140px] text-left">
                                {flight.remarks || 'Add remarks...'}
                              </span>
                              <Edit size={12} className="shrink-0 opacity-60" />
                            </button>
                          </td>
                          <td className="px-3 py-3 text-center">
                            <button 
                              onClick={(e) => { e.stopPropagation(); deleteRow(flight.id); }} 
                              className={`transition-all p-1.5 rounded flex items-center gap-1 mx-auto ${deletingId === flight.id ? 'bg-red-600 text-white animate-pulse px-2' : 'text-gray-300 hover:text-red-500 hover:bg-red-50'}`} 
                              title="Delete Row"
                            >
                              {deletingId === flight.id ? (
                                <span className="text-[10px] font-bold">DELETE?</span>
                              ) : (
                                <Trash2 size={16} />
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Tablet Double-Row Slimline View */}
            <div className="hidden lg:block xl:hidden space-y-2">
              {/* Headers */}
              <div className="bg-[#f8f9fa] border border-gray-200 px-3 py-2.5 rounded-xl flex items-center text-[10px] uppercase font-bold tracking-wider text-gray-500 font-mono gap-2 md:gap-3 shadow-sm">
                <div className="w-[54px] text-center select-none shrink-0 font-extrabold h-4 flex items-center justify-center"># / Key</div>
                <div className="w-[170px] pl-1 shrink-0 font-extrabold h-4 flex items-center">Pilot & Passenger / Second</div>
                <div className="w-[150px] text-center shrink-0 font-extrabold h-4 flex items-center justify-center">Launch & Tug Duration</div>
                <div className="w-[90px] text-center shrink-0 font-extrabold h-4 flex items-center justify-center">Glider Reg & Dur</div>
                <div className="w-[110px] text-center shrink-0 font-extrabold h-4 flex items-center justify-center">Times (Off / Landing)</div>
                <div className="flex-1 min-w-[120px] pl-1 font-extrabold h-4 flex items-center">Remarks & Est Cost</div>
                <div className="w-[40px] shrink-0 h-4 flex items-center justify-center"></div>
              </div>

              {/* Rows */}
              <div className="space-y-2">
                {sortedFlights.map((flight, rIndex) => {
                  const currentTugDuration = flight.tugStatus === 'towing' ? now - (flight.takeoffTime || 0) : flight.tugDuration;
                  const currentGliderDuration = flight.takeoffTime && flight.gliderStatus !== 'landed' ? now - flight.takeoffTime : flight.gliderDuration;
                  const isLockActive = flight.launchType === 'tug' && flight.takeoffTime !== null && flight.tugStatus !== 'landed';

                  return (
                    <div 
                      key={flight.id} 
                      className={`flex items-center gap-2 md:gap-3 py-2 px-3 bg-white rounded-xl border border-gray-200 shadow-sm transition-all hover:border-blue-300 hover:shadow-md ${
                        flight.tugStatus === 'towing' 
                          ? 'bg-red-50/20 border-red-200 shadow-red-50/20' 
                          : flight.tugStatus === 'landed' && flight.gliderStatus === 'flying' 
                            ? 'bg-amber-50/10 border-amber-200 shadow-amber-50/20' 
                            : ''
                      }`}
                    >
                        {/* 1. Index & Key */}
                        <div className="w-[54px] shrink-0 flex flex-col items-center justify-center gap-1">
                          <div className="flex items-center gap-1 font-mono font-bold text-gray-400 text-[11px] text-center">
                            {isLockActive && (
                              <Lock size={9} className="text-red-500 animate-pulse" title="Locked Active" />
                            )}
                            <span>{rIndex + 1}</span>
                          </div>
                          <div className="relative w-full">
                            <select 
                              value={flight.key}
                              onChange={(e) => updateFlight(flight.id, { key: e.target.value as FlightKey })}
                              className={`w-full py-0.5 text-[10px] text-center font-bold uppercase cursor-pointer rounded border transition-all appearance-none pr-3 ${
                                !flight.key 
                                  ? 'bg-slate-100 border-slate-200 text-gray-500 hover:bg-slate-200/50' 
                                  : 'bg-transparent border-transparent text-[#4169E1]'
                              }`}
                            >
                              <option value="">KEY...</option>
                              <option value="Club">Club</option>
                              <option value="Mutual">Mut</option>
                              <option value="AEF">AEF</option>
                              <option value="Other">Oth</option>
                            </select>
                            <div className="absolute inset-y-0 right-0.5 flex items-center pointer-events-none text-blue-400">
                              <ChevronDown size={9} />
                            </div>
                          </div>
                        </div>

                        {/* 2. Crew / Passengers */}
                        <div className="w-[170px] shrink-0 flex flex-col gap-1 justify-center font-sans">
                          <PilotSelect
                            value={flight.payingPerson}
                            onChange={(val) => updateFlight(flight.id, { payingPerson: val })}
                            onBlur={(val) => addPilotIfNeeded(val)}
                            options={dropdownSettings.pilots || []}
                            placeholder="Pilot (Solo/AEF/Trainee)..."
                            className={`w-full rounded px-1.5 py-0.5 text-[11px] font-bold transition-all focus:bg-white focus:border-[#4169E1] focus:ring-1 focus:ring-[#4169E1] outline-none ${
                              !flight.payingPerson 
                                ? 'bg-slate-100 border-slate-200 text-gray-900 placeholder:text-gray-400' 
                                : 'bg-transparent border border-transparent text-gray-800'
                            }`}
                          />
                          <PilotSelect
                            value={flight.secondPerson}
                            onChange={(val) => updateFlight(flight.id, { secondPerson: val })}
                            onBlur={(val) => addPilotIfNeeded(val)}
                            options={dropdownSettings.pilots || []}
                            placeholder="Second (Instructor/Pass)..."
                            className={`w-full rounded px-1.5 py-0.5 text-[11px] font-bold transition-all focus:bg-white focus:border-[#4169E1] focus:ring-1 focus:ring-[#4169E1] outline-none ${
                              !flight.secondPerson 
                                ? 'bg-slate-100 border-slate-200 text-gray-900 placeholder:text-gray-400' 
                                : 'bg-transparent border border-transparent text-gray-800'
                            }`}
                          />
                        </div>

                        {/* 3. Launch & Tug Info */}
                        <div className="w-[150px] shrink-0 flex flex-col items-center justify-center gap-1 font-sans">
                          {/* Top Row: Tug select & Launch Type Toggles */}
                          <div className="flex items-center gap-1 w-full justify-between">
                            <div className="w-[52%] shrink-0">
                              <RegistrationSelect
                                value={flight.tugReg}
                                onChange={(val) => updateFlight(flight.id, { tugReg: val })}
                                options={dropdownSettings.tugRegs}
                                placeholder="TUG"
                                selectClassName="bg-gray-50/50 hover:bg-gray-100/50 text-[10px] font-extrabold p-0.5 border border-gray-200/50 text-gray-700 rounded h-6 leading-none w-full"
                                onSaveCustomReg={(val) => saveCustomRegistration('tug', val)}
                              />
                            </div>
                            <div className="flex bg-gray-100 p-0.5 rounded-md border border-gray-200/50 shrink-0">
                              <button 
                                onClick={() => setLaunchType(flight.id, 'tug')}
                                disabled={flight.status !== 'ready'}
                                className={`px-1 py-0.5 rounded text-[8px] font-extrabold transition-all leading-none ${flight.launchType === 'tug' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400'}`}
                              >
                                TUG
                              </button>
                              <button 
                                onClick={() => setLaunchType(flight.id, 'winch')}
                                disabled={flight.status !== 'ready'}
                                className={`px-1 py-0.5 rounded text-[8px] font-extrabold transition-all leading-none ${flight.launchType === 'winch' ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-400'}`}
                              >
                                WCH
                              </button>
                              <button 
                                onClick={() => setLaunchType(flight.id, 'self')}
                                disabled={flight.status !== 'ready'}
                                className={`px-1 py-0.5 rounded text-[8px] font-extrabold transition-all leading-none ${flight.launchType === 'self' ? 'bg-white text-purple-600 shadow-sm' : 'text-gray-400'}`}
                              >
                                SELF
                              </button>
                            </div>
                          </div>

                          {/* Bottom Row: Duration and Launch Control */}
                          <div className="flex items-center gap-1 justify-center w-full">
                            {flight.launchType === 'tug' ? (
                              <>
                                <span className={flight.tugStatus === 'towing' ? 'text-red-600 font-bold' : 'text-amber-600 font-bold'}>
                                  <Duration ms={currentTugDuration} className="text-[11px] font-mono" />
                                </span>
                                {flight.tugStatus === 'ready' ? (
                                  <button onClick={() => startTug(flight.id)} className="bg-emerald-100 hover:bg-emerald-200 text-emerald-700 border border-[#bbf7d0] px-3 py-1.5 rounded-lg text-xs font-black transition-all shadow-xs uppercase tracking-wider leading-none">START</button>
                                ) : flight.tugStatus === 'towing' ? (
                                  <button onClick={() => stopTug(flight.id)} className="bg-red-600 hover:bg-red-700 text-white border border-red-700 px-5 py-2.5 rounded-xl text-xs font-black animate-pulse transition-all shadow-md uppercase tracking-widest leading-none">LAND</button>
                                ) : (
                                  <button 
                                    onClick={() => setPendingTime({ 
                                      id: flight.id, 
                                      field: 'releaseTime', 
                                      value: formatTime(flight.releaseTime) || new Date().toTimeString().substring(0, 5) 
                                    })}
                                    className="px-2 py-0.5 rounded hover:bg-amber-100/50 text-[10px] font-mono font-bold text-amber-600 transition-colors cursor-pointer"
                                    title="Click to edit release time"
                                  >
                                    {formatTime(flight.releaseTime) || '--:--'}
                                  </button>
                                )}
                              </>
                            ) : flight.launchType === 'winch' ? (
                              <div className="flex items-center gap-1">
                                <span className="text-[8px] font-extrabold text-orange-500 uppercase tracking-wider leading-none">WINCH</span>
                                {flight.status === 'ready' ? (
                                  <button onClick={() => startWinchLaunch(flight.id)} className="bg-orange-50 text-orange-600 border border-orange-200 px-1.5 py-0.5 rounded text-[8px] font-extrabold hover:bg-orange-100 leading-none">LAUNCH</button>
                                ) : (
                                  <div className="text-[8px] font-extrabold text-emerald-600 bg-emerald-50 px-1 rounded border border-emerald-100 leading-none">OK</div>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <span className="text-[8px] font-extrabold text-purple-500 uppercase tracking-wider leading-none">SELF</span>
                                {flight.status === 'ready' ? (
                                  <button onClick={() => startSelfLaunch(flight.id)} className="bg-purple-50 text-purple-600 border border-purple-200 px-1.5 py-0.5 rounded text-[8px] font-extrabold hover:bg-purple-100 leading-none">LAUNCH</button>
                                ) : (
                                  <div className="text-[8px] font-extrabold text-emerald-600 bg-emerald-50 px-1 rounded border border-emerald-100 leading-none">OK</div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* 4. Glider Reg & Dur */}
                        <div className="w-[90px] shrink-0 flex flex-col items-center justify-center gap-1 font-sans">
                          <div className="w-full">
                            <RegistrationSelect
                              value={flight.gliderReg}
                              onChange={(val) => updateFlight(flight.id, { gliderReg: val })}
                              options={dropdownSettings.gliderRegs}
                              placeholder="REG"
                              selectClassName="bg-blue-50/50 hover:bg-blue-100/50 text-[10px] font-extrabold p-0.5 border border-blue-100 text-blue-600 rounded h-6 leading-none w-full"
                              onSaveCustomReg={(val) => saveCustomRegistration('glider', val)}
                            />
                          </div>
                          <div className="flex items-center gap-1 text-blue-600 text-[11px] font-mono font-bold text-center leading-none">
                            <Duration ms={currentGliderDuration} className="text-[11px] font-mono font-bold" />
                          </div>
                        </div>

                        {/* 5. Times (Take Off / Landing) */}
                        <div className="w-[110px] shrink-0 flex flex-col items-center justify-center gap-1 font-sans">
                          {/* Take Off */}
                          <div className="relative flex items-center justify-center gap-0.5">
                            <span className="text-[10.5px] text-gray-500 font-black uppercase leading-none tracking-wide">OFF:</span>
                            <button 
                              onClick={() => setPendingTime({ 
                                id: flight.id, 
                                field: 'takeoffTime', 
                                value: formatTime(flight.takeoffTime) || new Date().toTimeString().substring(0, 5) 
                              })}
                              className="px-1.5 py-0.5 rounded hover:bg-gray-100 text-[11px] font-mono font-bold text-gray-600 transition-colors cursor-pointer"
                              title="Click to edit takeoff time"
                            >
                              {formatTime(flight.takeoffTime) || '--:--'}
                            </button>
                          </div>

                          {/* Landing */}
                          <div className="flex flex-col items-center justify-center w-full gap-1">
                            {flight.gliderStatus === 'landed' ? (
                              <>
                                <div className="relative flex items-center justify-center gap-0.5">
                                  <span className="text-[10.5px] text-gray-500 font-black uppercase leading-none tracking-wide">LND:</span>
                                  <button 
                                    onClick={() => setPendingTime({ 
                                      id: flight.id, 
                                      field: 'landingTime', 
                                      value: formatTime(flight.landingTime) || new Date().toTimeString().substring(0, 5) 
                                    })}
                                    className="px-1.5 py-0.5 rounded hover:bg-blue-50 text-[11px] font-mono font-bold text-blue-600 transition-colors cursor-pointer"
                                    title="Click to edit landing time"
                                  >
                                    {formatTime(flight.landingTime) || '--:--'}
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => undoGliderLand(flight.id)}
                                  className="text-[9px] text-amber-600 hover:text-amber-800 font-extrabold tracking-wide hover:underline uppercase transition-colors pointer-events-auto cursor-pointer"
                                  title="Un-land this glider"
                                >
                                  Undo Land
                                </button>
                              </>
                            ) : (
                              <button 
                                disabled={!flight.takeoffTime} 
                                onClick={() => landGlider(flight.id)} 
                                className="bg-blue-600 hover:bg-blue-700 text-white border border-blue-700 px-5 py-2.5 rounded-xl text-xs font-black transition-all shadow-md uppercase tracking-widest leading-none disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                LAND
                              </button>
                            )}
                          </div>
                        </div>

                        {/* 6. Remarks & Cost */}
                        <div className="flex-1 min-w-[120px] flex flex-col gap-1.5 justify-center font-sans">
                          <button
                            onClick={() => {
                              setActiveRemarksFlightId(flight.id);
                              setRemarksInputText(flight.remarks || '');
                            }}
                            className={`w-full text-left rounded-lg px-2 py-1.5 text-[11px] font-semibold italic transition-colors border ${
                              !flight.remarks 
                                ? 'bg-slate-50 hover:bg-slate-100 text-gray-400 border-slate-200' 
                                : 'bg-blue-50/45 hover:bg-blue-50 text-[#4169E1] border-blue-200/50'
                            } flex items-center justify-between gap-1`}
                          >
                            <span className="truncate max-w-[100px] text-left">
                              {flight.remarks || 'Add remarks...'}
                            </span>
                            <Edit size={10} className="shrink-0 opacity-60" />
                          </button>
                          <div className="flex items-center gap-1 leading-none">
                            <span className="text-[8px] font-extrabold text-gray-400 uppercase tracking-wider leading-none">Est:</span>
                            <span className="text-[11px] font-bold text-emerald-600 font-mono leading-none">
                              {flight.key === 'Mutual' ? (
                                `$${(calculateFlightCost(flight, dropdownSettings) / 2).toFixed(2)} + $${(calculateFlightCost(flight, dropdownSettings) / 2).toFixed(2)}`
                              ) : (
                                `$${calculateFlightCost(flight, dropdownSettings).toFixed(2)}`
                              )}
                            </span>
                          </div>
                        </div>

                        {/* 7. Action / Delete */}
                        <div className="w-[40px] shrink-0 flex items-center justify-center">
                          <button 
                            onClick={(e) => { e.stopPropagation(); deleteRow(flight.id); }} 
                            className={`transition-all p-1 rounded flex items-center justify-center ${deletingId === flight.id ? 'bg-red-600 text-white animate-pulse px-1.5' : 'text-gray-300 hover:text-red-500 hover:bg-red-50'}`} 
                            title="Delete Row"
                          >
                            {deletingId === flight.id ? (
                              <span className="text-[8px] font-black uppercase">DEL?</span>
                            ) : (
                              <Trash2 size={14} />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            {/* Mobile Card View */}
            <div className="lg:hidden space-y-4">
              {sortedFlights.map((flight, rIndex) => {
                const currentTugDuration = flight.tugStatus === 'towing' ? now - (flight.takeoffTime || 0) : flight.tugDuration;
                const currentGliderDuration = flight.takeoffTime && flight.gliderStatus !== 'landed' ? now - flight.takeoffTime : flight.gliderDuration;
                const isLockActive = flight.launchType === 'tug' && flight.takeoffTime !== null && flight.tugStatus !== 'landed';
                
                return (
                  <div key={flight.id} className={`bg-white rounded-xl shadow-sm border-l-4 overflow-hidden ${flight.tugStatus === 'towing' ? 'border-red-500 bg-red-50/5' : (flight.tugStatus === 'landed' && flight.gliderStatus === 'flying') ? 'border-amber-500 bg-amber-50/5' : flight.gliderStatus === 'landed' ? 'border-blue-500 bg-blue-50/5' : 'border-gray-200'}`}>
                    <div className="p-4 space-y-4">
                      {/* Card Header */}
                        <div className="flex justify-between items-start">
                          <div className="flex flex-col gap-2">
                            <div className="flex items-center gap-3">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-mono font-black text-xs relative ${isLockActive ? 'bg-red-50 text-red-600 ring-2 ring-red-200' : 'bg-gray-100 text-gray-400'}`}>
                                {rIndex + 1}
                                {isLockActive && (
                                  <span className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 shadow-sm">
                                    <Lock size={8} />
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-col gap-0.5">
                                <span className="text-[9px] font-bold text-gray-400 uppercase tracking-widest leading-none">Flight Key</span>
                                <div className="relative mt-1">
                                  <select 
                                    value={flight.key}
                                    onChange={(e) => updateFlight(flight.id, { key: e.target.value as FlightKey })}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold appearance-none pr-7 focus:ring-1 focus:ring-[#4169E1] transition-all border outline-none ${
                                      !flight.key 
                                        ? 'bg-amber-50 text-amber-800 border-amber-300' 
                                        : 'bg-blue-50 text-[#4169E1] border-transparent'
                                    }`}
                                  >
                                    <option value="">SELECT KEY...</option>
                                    <option value="Club">Club</option>
                                    <option value="Mutual">Mutual</option>
                                    <option value="AEF">AEF</option>
                                    <option value="Other">Other</option>
                                  </select>
                                  <ChevronDown size={10} className={`absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none ${!flight.key ? 'text-amber-500' : 'text-blue-400'}`} />
                                </div>
                              </div>
                            </div>                                                          {/* Launch Method Selection */}
                            <div className="flex bg-gray-100 p-0.5 rounded-lg border border-gray-200 w-fit">
                              <button 
                                onClick={() => setLaunchType(flight.id, 'tug')}
                                disabled={flight.status !== 'ready'}
                                className={`px-2 py-0.5 rounded-md text-[8px] font-bold transition-all ${flight.launchType === 'tug' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400'}`}
                              >
                                TUG
                              </button>
                              <button 
                                onClick={() => setLaunchType(flight.id, 'winch')}
                                disabled={flight.status !== 'ready'}
                                className={`px-2 py-0.5 rounded-md text-[8px] font-bold transition-all ${flight.launchType === 'winch' ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-400'}`}
                              >
                                WINCH
                              </button>
                              <button 
                                onClick={() => setLaunchType(flight.id, 'self')}
                                disabled={flight.status !== 'ready'}
                                className={`px-2 py-0.5 rounded-md text-[8px] font-bold transition-all ${flight.launchType === 'self' ? 'bg-white text-purple-600 shadow-sm' : 'text-gray-400'}`}
                              >
                                SELF
                              </button>
                            </div>

                            {/* Flight Cost Badge */}
                            <div className="mt-2 text-xs font-black text-emerald-600 bg-emerald-50 border border-emerald-150 px-2.5 py-1 rounded-lg w-fit flex flex-col gap-0.5">
                              <div className="flex items-center gap-1">
                                <span>Est. Cost:</span>
                                <span className="font-mono">
                                  {flight.key === 'Mutual' ? (
                                    `$${(calculateFlightCost(flight, dropdownSettings) / 2).toFixed(2)} + $${(calculateFlightCost(flight, dropdownSettings) / 2).toFixed(2)}`
                                  ) : (
                                    `$${calculateFlightCost(flight, dropdownSettings).toFixed(2)}`
                                  )}
                                </span>
                              </div>
                              {flight.key === 'Mutual' && (
                                <span className="text-[9px] text-emerald-600/70 font-bold self-start">(Mutual Split 50/50)</span>
                              )}
                            </div>
                          </div>
                          <button 
                            onClick={() => deleteRow(flight.id)} 
                            className={`p-2 rounded-lg transition-all flex items-center gap-2 ${deletingId === flight.id ? 'bg-red-600 text-white animate-pulse px-3' : 'text-gray-300 hover:text-red-500 hover:bg-red-50'}`}
                          >
                            {deletingId === flight.id ? (
                              <span className="text-xs font-bold uppercase tracking-tight">Confirm Delete?</span>
                            ) : (
                              <Trash2 size={18} />
                            )}
                          </button>
                        </div>

                      {/* Pilots */}
                      <div className="grid grid-cols-2 gap-4 border-b border-gray-100 pb-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Pilot / Payer</label>
                          <PilotSelect
                            value={flight.payingPerson}
                            onChange={(val) => updateFlight(flight.id, { payingPerson: val })}
                            onBlur={(val) => addPilotIfNeeded(val)}
                            options={dropdownSettings.pilots || []}
                            placeholder="Name..."
                            className={`w-full rounded-lg px-3 py-2 text-sm font-bold transition-all focus:bg-white focus:border-[#4169E1] focus:ring-1 focus:ring-[#4169E1] outline-none ${
                              !flight.payingPerson 
                                ? 'bg-slate-100 border border-slate-300 text-gray-950 placeholder:text-gray-500 hover:bg-slate-200/50' 
                                : 'bg-gray-50 border border-transparent text-gray-800'
                            }`}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Second Person</label>
                          <PilotSelect
                            value={flight.secondPerson}
                            onChange={(val) => updateFlight(flight.id, { secondPerson: val })}
                            onBlur={(val) => addPilotIfNeeded(val)}
                            options={dropdownSettings.pilots || []}
                            placeholder="Instructor..."
                            className={`w-full rounded-lg px-3 py-2 text-sm font-bold transition-all focus:bg-white focus:border-[#4169E1] focus:ring-1 focus:ring-[#4169E1] outline-none ${
                              !flight.secondPerson 
                                ? 'bg-slate-100 border border-slate-300 text-gray-950 placeholder:text-gray-500 hover:bg-slate-200/50' 
                                : 'bg-gray-50 border border-transparent text-gray-800'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Asset & Toggles */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="bg-amber-50/30 rounded-xl p-3 border border-amber-100 space-y-3">
                          {flight.launchType === 'tug' ? (
                            <>
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-[10px] font-bold text-amber-600 uppercase shrink-0">Tug Reg</span>
                                <RegistrationSelect
                                  value={flight.tugReg}
                                  onChange={(val) => updateFlight(flight.id, { tugReg: val })}
                                  options={dropdownSettings.tugRegs}
                                  placeholder="TUG"
                                  className="w-24"
                                  selectClassName="bg-white rounded border border-gray-100 text-xs text-amber-700 font-bold"
                                  onSaveCustomReg={(val) => saveCustomRegistration('tug', val)}
                                />
                              </div>
                              <div className="text-center text-amber-600">
                                <Duration ms={currentTugDuration} className="text-xl" />
                              </div>
                              <div className="space-y-2">
                                 {flight.tugStatus === 'ready' ? (
                                  <button onClick={() => startTug(flight.id)} className="w-full bg-emerald-600 text-white rounded-lg py-2 text-xs font-bold shadow-sm">START TUG</button>
                                ) : flight.tugStatus === 'towing' ? (
                                  <button onClick={() => stopTug(flight.id)} className="w-full bg-red-600 text-white rounded-lg py-2 text-xs font-bold shadow-sm animate-pulse">LAND TUG</button>
                                 ) : (
                                  <div className="flex flex-col items-center gap-1">
                                    <span className="text-[8px] text-amber-400 font-bold uppercase">LANDED @</span>
                                    <button 
                                      onClick={() => setPendingTime({ 
                                        id: flight.id, 
                                        field: 'releaseTime', 
                                        value: formatTime(flight.releaseTime) || new Date().toTimeString().substring(0, 5) 
                                      })}
                                      className="bg-white/50 rounded-lg px-2 py-1 text-xs font-mono font-bold w-full text-center hover:bg-white text-amber-600 transition-colors cursor-pointer"
                                      title="Click to edit release time"
                                    >
                                      {formatTime(flight.releaseTime) || '--:--'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </>
                          ) : flight.launchType === 'winch' ? (
                            <div className="flex flex-col items-center py-2 space-y-3 font-bold">
                              <span className="text-[10px] text-orange-500 uppercase tracking-widest text-center">WINCH LAUNCH</span>
                              {flight.status === 'ready' ? (
                                <button onClick={() => startWinchLaunch(flight.id)} className="w-full bg-orange-600 text-white rounded-lg py-3 text-[10px] font-bold shadow-lg shadow-orange-100 uppercase">START FLIGHT</button>
                              ) : (
                                <div className="bg-emerald-50 text-emerald-600 px-4 py-2 rounded-xl border border-emerald-100 text-[10px]">LAUNCHED</div>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col items-center py-2 space-y-3 font-bold">
                              <span className="text-[10px] text-purple-500 uppercase tracking-widest text-center">SELF LAUNCH</span>
                              {flight.status === 'ready' ? (
                                <button onClick={() => startSelfLaunch(flight.id)} className="w-full bg-purple-600 text-white rounded-lg py-3 text-[10px] font-bold shadow-lg shadow-purple-100 uppercase">START FLIGHT</button>
                              ) : (
                                <div className="bg-emerald-50 text-emerald-600 px-4 py-2 rounded-xl border border-emerald-100 text-[10px]">LAUNCHED</div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="bg-blue-50/30 rounded-xl p-3 border border-blue-100 space-y-3">
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[10px] font-bold text-blue-600 uppercase shrink-0">Glider</span>
                            <RegistrationSelect
                              value={flight.gliderReg}
                              onChange={(val) => updateFlight(flight.id, { gliderReg: val })}
                              options={dropdownSettings.gliderRegs}
                              placeholder="GLIDER"
                              className="w-24"
                              selectClassName="bg-white rounded border border-gray-100 text-xs text-blue-600 font-bold"
                              onSaveCustomReg={(val) => saveCustomRegistration('glider', val)}
                            />
                          </div>
                          <div className="text-center text-blue-600">
                            <Duration ms={currentGliderDuration} className="text-xl" />
                          </div>
                          <div className="space-y-2">
                            {flight.gliderStatus === 'landed' ? (
                              <div className="flex flex-col items-center gap-1.5">
                                <span className="text-[8px] text-blue-400 font-bold uppercase">LANDED @</span>
                                <button 
                                  onClick={() => setPendingTime({ 
                                    id: flight.id, 
                                    field: 'landingTime', 
                                    value: formatTime(flight.landingTime) || new Date().toTimeString().substring(0, 5) 
                                  })}
                                  className="bg-white/50 rounded-lg px-2 py-1 text-xs font-mono font-bold w-full text-center hover:bg-white text-blue-650 transition-colors cursor-pointer"
                                  title="Click to edit landing time"
                                >
                                  {formatTime(flight.landingTime) || '--:--'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => undoGliderLand(flight.id)}
                                  className="text-[10px] text-amber-600 hover:text-amber-800 font-bold underline uppercase transition-colors pointer-events-auto cursor-pointer"
                                >
                                  Undo Land
                                </button>
                              </div>
                            ) : (
                              <button disabled={!flight.takeoffTime} onClick={() => landGlider(flight.id)} className="w-full bg-blue-600 text-white rounded-lg py-2 text-xs font-bold shadow-sm disabled:opacity-30">GLIDER LAND</button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Times & Remarks */}
                      <div className="pt-2 grid grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase">Take Off</label>
                          <button 
                            onClick={() => setPendingTime({ 
                              id: flight.id, 
                              field: 'takeoffTime', 
                              value: formatTime(flight.takeoffTime) || new Date().toTimeString().substring(0, 5) 
                            })}
                            className="w-full bg-gray-55/40 text-left rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-gray-700 hover:bg-gray-100 transition-colors block cursor-pointer"
                            title="Click to edit takeoff time"
                          >
                            {formatTime(flight.takeoffTime) || '--:--'}
                          </button>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase">Remarks</label>
                          <button
                            onClick={() => {
                              setActiveRemarksFlightId(flight.id);
                              setRemarksInputText(flight.remarks || '');
                            }}
                            className={`w-full text-left rounded-lg px-3 py-1.5 text-xs font-semibold italic transition-all border ${
                              !flight.remarks 
                                ? 'bg-slate-50 hover:bg-slate-100 text-gray-400 border-slate-200' 
                                : 'bg-blue-50/45 hover:bg-blue-50 text-[#4169E1] border-blue-200/50'
                            } flex items-center justify-between gap-1`}
                          >
                            <span className="truncate max-w-[130px] text-left">
                              {flight.remarks || 'Add remarks...'}
                            </span>
                            <Edit size={11} className="shrink-0 opacity-60" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Empty State */}
            {flights.length === 0 && (
              <div className="py-20 text-center bg-white rounded-2xl border-2 border-dashed border-gray-200">
                <button 
                  onClick={async () => {
                    if (window.confirm("Are you sure you want to add a new flight entry?")) {
                      await addRow();
                    }
                  }} 
                  className="flex items-center gap-2 mx-auto bg-gray-100 border border-gray-200 text-gray-400 px-8 py-4 rounded-xl font-bold hover:bg-gray-200 hover:text-gray-600 transition-all"
                >
                  <Plus size={24} />
                  Add First Flight Entry
                </button>
              </div>
            )}
          </div>
        ) : view === 'archived' ? (
          <div className="max-w-5xl mx-auto space-y-6">
            <AnimatePresence mode="wait">
              {!selectedSheet ? (
                <motion.div 
                  key="sheet-list"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-6"
                >
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                    <div>
                      <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Historical Archives</h2>
                      <p className="text-xs sm:text-sm text-gray-500">View and review completed daily sheets</p>
                    </div>
                    <div className="text-[10px] sm:text-xs font-mono text-gray-400 bg-white px-3 py-1.5 rounded-lg border border-gray-200 w-fit">
                      {archived.length} DAILY SHEETS ARCHIVED
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {archived.length === 0 ? (
                      <div className="col-span-full py-20 text-center bg-white rounded-2xl border-2 border-dashed border-gray-200 text-gray-400 italic">
                        No archived flight sheets found.
                      </div>
                    ) : (
                      archived.map((sheet) => (
                        <div 
                          key={sheet.id} 
                          className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden hover:border-[#4169E1] transition-all group"
                        >
                          <div className="p-5 border-b border-gray-100 bg-gray-50/50 flex justify-between items-start">
                            <div className="space-y-1">
                              <div className="text-[10px] font-mono font-bold text-gray-400 uppercase tracking-widest">Flight Sheet</div>
                              <div className="text-lg font-black text-gray-800">{sheet.date}</div>
                            </div>
                            <button 
                              onClick={() => deleteArchivedSheet(sheet.id)}
                              className="text-gray-300 hover:text-red-500 transition-colors p-1.5 hover:bg-red-50 rounded"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                          <div className="p-5 flex justify-between items-center">
                            <div className="flex flex-col">
                              <span className="text-[10px] text-gray-400 font-bold uppercase">Activity</span>
                              <span className="text-sm font-bold text-gray-700">{sheet.flights.length} Logged Entries</span>
                            </div>
                            <button 
                              onClick={() => setSelectedSheet(sheet)}
                              className="flex items-center gap-2 bg-[#4169E1] text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-[#2B4492] transition-all shadow-sm"
                            >
                              <Eye size={14} />
                              VIEW
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              ) : (
                <motion.div 
                  key="sheet-viewer"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div className="flex items-center justify-between">
                    <button 
                      onClick={() => {
                        setSelectedSheet(null);
                        setIsEditingArchive(false);
                      }}
                      className="flex items-center gap-2 text-gray-500 hover:text-[#4169E1] font-bold text-sm transition-colors group"
                    >
                      <ChevronLeft size={20} className="group-hover:-translate-x-1 transition-transform" />
                      BACK
                    </button>
                    {isEditingArchive ? (
                      <div className="flex gap-2">
                        <button 
                          onClick={() => {
                            setIsEditingArchive(false);
                            setEditingArchiveData(null);
                          }}
                          className="px-4 py-2 border border-gray-200 rounded-xl text-xs font-bold text-gray-400 hover:bg-gray-50 uppercase shadow-sm"
                        >
                          Cancel
                        </button>
                        <button 
                          onClick={saveArchivedSheetEdits}
                          className="px-6 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 shadow-lg active:scale-95 transition-all uppercase"
                        >
                          Save Changes
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button 
                          onClick={startEditingArchive}
                          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-500 hover:text-[#4169E1] hover:border-[#4169E1] transition-all shadow-sm active:scale-95"
                        >
                          <Edit size={14} />
                          EDIT RECORD
                        </button>
                        <button 
                          onClick={() => exportSheetToPDF(selectedSheet)}
                          disabled={isExportingPDF}
                          className="flex items-center gap-2 px-4 py-2 bg-[#4169E1] hover:bg-[#2B4492] text-white rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 disabled:opacity-50"
                        >
                          {isExportingPDF ? (
                            <>
                              <span className="animate-spin inline-block w-3 h-3 border-2 border-white border-t-transparent rounded-full mr-1" />
                              EXPORTING...
                            </>
                          ) : (
                            <>
                              <FileDown size={14} />
                              EXPORT PDF
                            </>
                          )}
                        </button>
                      </div>
                    )}
                    <div className="text-right">
                      <div className="text-[10px] font-mono font-bold text-gray-400 uppercase">Archive Date</div>
                      {isEditingArchive && editingArchiveData ? (
                        <input 
                          type="date" 
                          value={editingArchiveData.date}
                          onChange={(e) => setEditingArchiveData({ ...editingArchiveData, date: e.target.value })}
                          className="text-lg font-black text-[#4169E1] border-b-2 border-[#4169E1] outline-none bg-transparent"
                        />
                      ) : (
                        <div className="text-lg sm:text-xl font-black text-gray-900">{selectedSheet.date}</div>
                      )}
                    </div>
                  </div>

                  <div className="bg-white rounded-xl shadow-xl border border-gray-200 overflow-hidden">
                     <div className="px-4 sm:px-6 py-4 border-b border-gray-100 bg-[#4169E1]/5 flex justify-between items-center">
                        <h3 className="font-bold text-gray-800 text-sm sm:text-base">
                          {isEditingArchive ? 'Editing Historical Data' : 'Archived Flight Log'}
                        </h3>
                        {isEditingArchive && <span className="text-[10px] bg-amber-100 text-amber-700 px-2 py-1 rounded font-bold uppercase animate-pulse">Admin Edit Mode</span>}
                     </div>
                      {/* Utilization Summaries */}
                      <div className="px-4 sm:px-6 py-4 border-b border-gray-100 bg-gray-50/50 grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Glider Utilization Summary */}
                        <div>
                          <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2.5">
                            Glider Utilization (Daily Flight Times Summary)
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {(() => {
                              const currentF = isEditingArchive && editingArchiveData ? editingArchiveData.flights : selectedSheet.flights;
                              const sums = computeGliderSummary(currentF);
                              const counts = computeGliderFlightCount(currentF);
                              const keys = Object.keys(sums);
                              if (keys.length === 0) {
                                return <span className="text-xs italic text-gray-400">No glider flights registered today.</span>;
                              }
                              return keys.map(reg => (
                                <div key={reg} className="bg-white border border-[#4169E1]/15 rounded-xl px-3.5 py-1.5 flex items-center gap-2 shadow-2xs">
                                  <span className="text-xs font-black text-[#4169E1] font-mono">{reg}</span>
                                  <span className="text-gray-300">|</span>
                                  <Duration ms={sums[reg]} className="text-xs text-gray-700" />
                                  <span className="text-gray-300">|</span>
                                  <span className="text-xs font-bold text-gray-500 font-sans">{counts[reg]} {counts[reg] === 1 ? 'flight' : 'flights'}</span>
                                </div>
                              ));
                            })()}
                          </div>
                        </div>
 
                        {/* Tug Utilization Summary */}
                        <div>
                          <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2.5">
                            Tug Utilization (Daily Tow Times Summary)
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {(() => {
                              const currentF = isEditingArchive && editingArchiveData ? editingArchiveData.flights : selectedSheet.flights;
                              const sums = computeTugSummary(currentF);
                              const counts = computeTugFlightCount(currentF);
                              const keys = Object.keys(sums);
                              if (keys.length === 0) {
                                return <span className="text-xs italic text-gray-400">No tug flights registered today.</span>;
                              }
                              return keys.map(reg => (
                                <div key={reg} className="bg-white border border-rose-200 rounded-xl px-3.5 py-1.5 flex items-center gap-2 shadow-2xs">
                                  <span className="text-xs font-black text-rose-600 font-mono">{reg}</span>
                                  <span className="text-gray-300">|</span>
                                  <Duration ms={sums[reg]} className="text-xs text-gray-700" />
                                  <span className="text-gray-300">|</span>
                                  <span className="text-xs font-bold text-gray-500 font-sans">{counts[reg]} {counts[reg] === 1 ? 'flight' : 'flights'}</span>
                                </div>
                              ));
                            })()}
                          </div>
                        </div>
                      </div>

                     <div className="overflow-x-auto">
                        <table className="w-full text-xs sm:text-sm">
                          <thead className="bg-[#f8f9fa] border-b-2 border-gray-200">
                            <tr className="text-[10px] uppercase tracking-wider font-bold text-gray-500 font-mono">
                              <th className="px-3 py-4 text-center border-r border-gray-100 w-12">#</th>
                              <th className="px-3 py-4 text-center border-r border-gray-100 w-24">Key</th>
                              <th className="px-4 py-4 text-left border-r border-gray-100">Details & Crew</th>
                              <th className="px-4 py-4 text-center border-r border-gray-100">Takeoff</th>
                              <th className="px-4 py-4 text-center border-r border-gray-100">Tug Land</th>
                              <th className="px-4 py-4 text-center border-r border-gray-100">Glider/Land</th>
                              <th className="px-4 py-4 text-center border-r border-gray-100 w-24">Tug Dur</th>
                              <th className="px-4 py-4 text-center border-r border-gray-100 w-24">Glider Dur</th>
                              <th className="px-4 py-4 text-center border-r border-gray-100 w-24">Cost</th>
                              <th className="px-4 py-4 text-left">Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 font-mono">
                             {(isEditingArchive && editingArchiveData ? editingArchiveData.flights : selectedSheet.flights).map((f, rIndex) => (
                               <tr key={f.id} className="hover:bg-gray-50">
                                  <td className="px-3 py-4 text-center text-gray-400 border-r border-gray-100">{rIndex + 1}</td>
                                  <td className="px-2 py-4 border-r border-gray-100 text-center">
                                    {isEditingArchive ? (
                                      <div className="relative group">
                                        <select 
                                          value={f.key || ''}
                                          onChange={(e) => updateArchiveFlightField(f.id, 'key', e.target.value as FlightKey)}
                                          className="w-full py-1 pl-1 pr-4 text-[10px] text-center font-bold uppercase cursor-pointer rounded transition-all appearance-none focus:ring-1 focus:ring-[#4169E1] focus:border-[#4169E1] bg-gray-50 border border-gray-200 text-gray-700"
                                        >
                                          <option value="">KEY...</option>
                                          <option value="Club">Club</option>
                                          <option value="Mutual">Mutual</option>
                                          <option value="AEF">AEF</option>
                                          <option value="Other">Other</option>
                                        </select>
                                      </div>
                                    ) : (
                                      f.key ? (
                                        <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                          f.key === 'Mutual' ? 'bg-orange-100 text-orange-700' :
                                          f.key === 'Club' ? 'bg-blue-100 text-blue-700' :
                                          f.key === 'AEF' ? 'bg-purple-100 text-purple-700' :
                                          'bg-gray-100 text-gray-700'
                                        }`}>
                                          {f.key}
                                        </span>
                                      ) : (
                                        <span className="text-gray-300">-</span>
                                      )
                                    )}
                                  </td>
                                  <td className="px-4 py-4 border-r border-gray-100">
                                    {isEditingArchive ? (
                                      <div className="space-y-1">
                                        <PilotSelect
                                          value={f.payingPerson}
                                          placeholder="Pilot"
                                          onChange={(val) => updateArchiveFlightField(f.id, 'payingPerson', val)}
                                          onBlur={(val) => addPilotIfNeeded(val)}
                                          options={dropdownSettings.pilots || []}
                                          className="w-full bg-blue-50/50 rounded px-2 py-1 text-[11px] font-bold outline-none border border-transparent"
                                        />
                                        <PilotSelect
                                          value={f.secondPerson}
                                          placeholder="Second"
                                          onChange={(val) => updateArchiveFlightField(f.id, 'secondPerson', val)}
                                          onBlur={(val) => addPilotIfNeeded(val)}
                                          options={dropdownSettings.pilots || []}
                                          className="w-full bg-gray-50/50 rounded px-2 py-1 text-[10px] outline-none border border-transparent"
                                        />
                                      </div>
                                    ) : (
                                      <div className="space-y-0.5">
                                        <div className="font-bold text-gray-800">{f.payingPerson}</div>
                                        <div className="text-[10px] text-gray-400">{f.secondPerson || '-'}</div>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-4 text-center border-r border-gray-100">
                                    {isEditingArchive ? (
                                      <button 
                                        onClick={() => setPendingTime({ 
                                          id: f.id, 
                                          field: 'takeoffTime', 
                                          value: formatTime(f.takeoffTime) || new Date().toTimeString().substring(0, 5),
                                          isArchive: true
                                        })}
                                        className="bg-gray-55/40 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer w-full text-center block"
                                        title="Click to edit takeoff time"
                                      >
                                        {formatTime(f.takeoffTime) || '--:--'}
                                      </button>
                                    ) : (
                                      <span className="font-bold text-gray-600">{formatTime(f.takeoffTime)}</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-4 text-center border-r border-gray-100">
                                    {isEditingArchive ? (
                                      <div className="space-y-1">
                                        <RegistrationSelect
                                          value={f.tugReg}
                                          onChange={(val) => updateArchiveFlightField(f.id, 'tugReg', val)}
                                          options={dropdownSettings.tugRegs}
                                          placeholder="TUG"
                                          className="w-24 mx-auto"
                                          selectClassName="bg-amber-50 rounded text-[10px] text-amber-700 font-bold"
                                          onSaveCustomReg={(val) => saveCustomRegistration('tug', val)}
                                        />
                                        <button 
                                          onClick={() => setPendingTime({ 
                                            id: f.id, 
                                            field: 'releaseTime', 
                                            value: formatTime(f.releaseTime) || new Date().toTimeString().substring(0, 5),
                                            isArchive: true
                                          })}
                                          className="bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 text-[10px] font-mono font-bold text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer w-full text-center block"
                                          title="Click to edit release time"
                                        >
                                          {formatTime(f.releaseTime) || '--:--'}
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="space-y-0.5">
                                        <div className="text-[10px] font-black text-amber-600">{f.tugReg || '-'}</div>
                                        <div className="text-[10px] text-gray-500">{formatTime(f.releaseTime)}</div>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-4 text-center border-r border-gray-100">
                                    {isEditingArchive ? (
                                      <div className="space-y-1">
                                        <RegistrationSelect
                                          value={f.gliderReg}
                                          onChange={(val) => updateArchiveFlightField(f.id, 'gliderReg', val)}
                                          options={dropdownSettings.gliderRegs}
                                          placeholder="GLIDER"
                                          className="w-24 mx-auto"
                                          selectClassName="bg-blue-50 rounded text-[10px] text-blue-600 font-bold"
                                          onSaveCustomReg={(val) => saveCustomRegistration('glider', val)}
                                        />
                                        <button 
                                          onClick={() => setPendingTime({ 
                                            id: f.id, 
                                            field: 'landingTime', 
                                            value: formatTime(f.landingTime) || new Date().toTimeString().substring(0, 5),
                                            isArchive: true
                                          })}
                                          className="bg-blue-50 border border-blue-200 rounded-lg px-2 py-1 text-[10px] font-mono font-bold text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer w-full text-center block"
                                          title="Click to edit landing time"
                                        >
                                          {formatTime(f.landingTime) || '--:--'}
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="space-y-0.5">
                                        <div className="text-[10px] font-black text-blue-600">{f.gliderReg}</div>
                                        <div className="text-[10px] text-gray-500">{formatTime(f.landingTime)}</div>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-4 text-center border-r border-gray-100 text-amber-600">
                                    {(() => {
                                      if (f.launchType === 'winch' || f.launchType === 'self') {
                                        return <span className="text-gray-300">-</span>;
                                      }
                                      const takeoff = f.takeoffTime || 0;
                                      const release = f.releaseTime || 0;
                                      const duration = (release > takeoff) ? (release - takeoff) : (f.tugDuration || 0);
                                      return <Duration ms={duration} />;
                                    })()}
                                  </td>
                                  <td className="px-4 py-4 text-center border-r border-gray-100 text-blue-600">
                                    {(() => {
                                      const takeoff = f.takeoffTime || 0;
                                      const landing = f.landingTime || 0;
                                      const duration = (landing > takeoff) ? (landing - takeoff) : f.gliderDuration;
                                      return <Duration ms={duration} />;
                                    })()}
                                  </td>
                                  <td className="px-4 py-4 text-center border-r border-gray-100 text-emerald-600 font-bold font-mono">
                                    {f.key === 'Mutual' ? (
                                      <div className="leading-tight flex flex-col items-center justify-center">
                                        <span className="text-emerald-600">${(calculateFlightCost(f, dropdownSettings) / 2).toFixed(2)}</span>
                                        <span className="text-[9px] text-gray-300 font-normal my-0.5 border-t border-gray-100 w-10 block"></span>
                                        <span className="text-emerald-600">${(calculateFlightCost(f, dropdownSettings) / 2).toFixed(2)}</span>
                                      </div>
                                    ) : (
                                      `$${calculateFlightCost(f, dropdownSettings).toFixed(2)}`
                                    )}
                                  </td>
                                  <td className="px-4 py-4">
                                    {isEditingArchive ? (
                                      <input 
                                        type="text" 
                                        value={f.remarks} 
                                        onChange={(e) => updateArchiveFlightField(f.id, 'remarks', e.target.value)}
                                        className="w-full border-b border-gray-100 text-[11px] outline-none italic"
                                      />
                                    ) : (
                                      <div className="text-[10px] italic text-gray-400 truncate max-w-[150px]" title={f.remarks}>{f.remarks || '-'}</div>
                                    )}
                                  </td>
                               </tr>
                             ))}
                          </tbody>
                        </table>
                     </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto space-y-6">
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-gray-900 uppercase tracking-tighter">Admin Control Node</h2>
                  <p className="text-xs sm:text-sm text-gray-500 font-medium">Security monitoring and access control</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    id="admin-change-log-btn"
                    onClick={() => setShowChangeLogModal(true)}
                    className="flex items-center gap-1.5 text-xs font-bold text-[#4169E1] bg-blue-50 border border-blue-200 px-4 py-2 rounded-xl hover:bg-blue-100 uppercase shadow-sm transition-all active:scale-95 cursor-pointer"
                    title="View System Change Log"
                  >
                    <ClipboardList size={14} className="text-[#4169E1]" />
                    <span>Change Log</span>
                  </button>
                  <div className="hidden lg:flex flex-col items-end mr-2">
                    <span className="text-[10px] text-gray-400 font-mono font-bold uppercase">System Status</span>
                    <span className="text-xs font-mono font-bold text-emerald-500">ENCRYPTED LINK ACTIVE</span>
                  </div>
                  <button onClick={() => setView('sheet')} className="text-xs font-bold text-gray-500 bg-white border border-gray-200 px-4 py-2 rounded-xl hover:bg-gray-50 uppercase shadow-sm transition-all active:scale-95 cursor-pointer">Exit Terminal</button>
                </div>
              </div>

              {/* Admin Navigation */}
              <div className="flex bg-white p-1 rounded-2xl shadow-sm border border-gray-200 w-fit">
                <button 
                  onClick={() => setAdminTab('users')}
                  className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold transition-all ${adminTab === 'users' ? 'bg-[#4169E1] text-white shadow-lg' : 'text-gray-500 hover:bg-gray-50'}`}
                >
                  <Users size={14} />
                  <span>USERS</span>
                </button>
                <button 
                  onClick={() => setAdminTab('history')}
                  className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold transition-all ${adminTab === 'history' ? 'bg-[#4169E1] text-white shadow-lg' : 'text-gray-500 hover:bg-gray-50'}`}
                >
                  <History size={14} />
                  <span>LOGIN HISTORY</span>
                </button>
                <button 
                  onClick={() => setAdminTab('logs')}
                  className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold transition-all ${adminTab === 'logs' ? 'bg-[#4169E1] text-white shadow-lg' : 'text-gray-500 hover:bg-gray-50'}`}
                >
                  <ClipboardList size={14} />
                  <span>AUDIT LOGS</span>
                </button>
                <button 
                  onClick={() => setAdminTab('registrations')}
                  className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold transition-all ${adminTab === 'registrations' ? 'bg-[#4169E1] text-white shadow-lg' : 'text-gray-500 hover:bg-gray-50'}`}
                >
                  <Plane size={14} />
                  <span>REGISTRATIONS</span>
                </button>
              </div>

              <div className="bg-white rounded-3xl shadow-xl border border-gray-200 overflow-hidden min-h-[400px]">
                <AnimatePresence mode="wait">
                  {adminTab === 'users' ? (
                    <motion.div 
                      key="users"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="overflow-x-auto"
                    >
                      <table className="w-full">
                        <thead className="bg-[#fcfdfe] border-b border-gray-100">
                          <tr className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                            <th className="px-8 py-5 text-left">User Profile</th>
                            <th className="px-6 py-5 text-left">Access Status</th>
                            <th className="hidden lg:table-cell px-6 py-5 text-center">UID Reference</th>
                            <th className="px-6 py-5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {users.map((u) => (
                            <tr key={u.uid} className={`hover:bg-blue-50/10 transition-colors ${u.isRevoked ? 'bg-red-50/20 opacity-70' : ''}`}>
                              <td className="px-8 py-4">
                                <div className="flex items-center gap-4">
                                  {u.photoURL ? (
                                    <img src={u.photoURL} className="w-10 h-10 rounded-full border-2 border-white shadow-sm" referrerPolicy="no-referrer" />
                                  ) : (
                                    <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-sm font-bold text-gray-400 border border-gray-200">
                                      {u.displayName?.[0] || '?'}
                                    </div>
                                  )}
                                  <div>
                                    <div className="font-bold text-gray-800 text-sm">{u.displayName || 'Unnamed Node'}</div>
                                    <div className="text-xs text-gray-400 font-medium">{u.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                {u.isRevoked ? (
                                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-100 text-red-600 text-[10px] font-bold border border-red-200 uppercase tracking-tighter">
                                    <Ban size={10} />
                                    Access Revoked
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-600 text-[10px] font-bold border border-emerald-200 uppercase tracking-tighter">
                                    <CheckCircle2 size={10} />
                                    Active Account
                                  </div>
                                )}
                              </td>
                              <td className="hidden lg:table-cell px-6 py-4 font-mono text-[9px] text-gray-300 text-center select-all">{u.uid}</td>
                              <td className="px-8 py-4 text-right">
                                <button 
                                  onClick={() => toggleUserRevoke(u.uid, !!u.isRevoked)}
                                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-bold border transition-all ${u.isRevoked ? 'bg-emerald-600 text-white border-emerald-700 shadow-emerald-100' : 'bg-red-50 text-red-600 border-red-100 hover:bg-red-600 hover:text-white'} shadow-sm active:scale-95`}
                                >
                                  {u.isRevoked ? <LogIn size={14} /> : <LogOut size={14} />}
                                  <span>{u.isRevoked ? 'RESTORE ACCESS' : 'REVOKE ACCESS'}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </motion.div>
                  ) : adminTab === 'history' ? (
                    <motion.div 
                      key="history"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="overflow-x-auto"
                    >
                      <table className="w-full">
                        <thead className="bg-[#fcfdfe] border-b border-gray-100">
                          <tr className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                            <th className="px-8 py-5 text-left">Login Event</th>
                            <th className="px-6 py-5 text-left">User Email</th>
                            <th className="px-6 py-5 text-right">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {loginHistory.map((h, i) => (
                            <tr key={h.id || i} className="hover:bg-gray-50/50 transition-colors">
                              <td className="px-8 py-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-500 flex items-center justify-center">
                                    <LogIn size={16} />
                                  </div>
                                  <span className="text-sm font-bold text-gray-700">{h.displayName || 'Unknown'}</span>
                                </div>
                              </td>
                              <td className="px-6 py-4 text-sm text-gray-500">{h.userEmail}</td>
                              <td className="px-8 py-4 text-right">
                                <div className="text-xs font-bold text-gray-700">
                                  {h.timestamp?.toDate ? h.timestamp.toDate().toLocaleString() : 'Recently'}
                                </div>
                              </td>
                            </tr>
                          ))}
                          {loginHistory.length === 0 && (
                            <tr>
                              <td colSpan={3} className="py-20 text-center text-gray-400 font-medium italic">No historical login data available yet.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </motion.div>
                  ) : adminTab === 'logs' ? (
                    <motion.div 
                      key="logs"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="overflow-x-auto"
                    >
                      <table className="w-full">
                        <thead className="bg-[#fcfdfe] border-b border-gray-100">
                          <tr className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
                            <th className="px-8 py-5 text-left">Operation</th>
                            <th className="px-6 py-5 text-left">Internal Details</th>
                            <th className="hidden lg:table-cell px-6 py-5 text-left">Author</th>
                            <th className="px-8 py-5 text-right">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {adminLogs.map((l, i) => (
                            <tr key={l.id || i} className="hover:bg-gray-50/50 transition-colors">
                              <td className="px-8 py-4">
                                <div className="inline-flex px-2 py-1 rounded bg-gray-100 text-[10px] font-mono font-bold text-gray-600 border border-gray-200">
                                  {l.action}
                                </div>
                              </td>
                              <td className="px-6 py-4 text-xs text-gray-500 max-w-xs truncate" title={l.details}>{l.details}</td>
                              <td className="hidden lg:table-cell px-6 py-4 text-xs font-medium text-gray-400">{l.userEmail}</td>
                              <td className="px-8 py-4 text-right">
                                <span className="text-xs font-mono text-gray-400">
                                  {l.timestamp?.toDate ? l.timestamp.toDate().toLocaleString() : 'Syncing...'}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {adminLogs.length === 0 && (
                            <tr>
                              <td colSpan={4} className="py-20 text-center text-gray-400 font-medium italic">Audit log stream empty.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </motion.div>
                  ) : adminTab === 'registrations' ? (
                    <motion.div 
                      key="registrations"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 10 }}
                      className="p-6 md:p-8 space-y-8"
                    >
                      <div className="border-b border-gray-100 pb-4">
                        <h3 className="text-lg font-bold text-gray-800">Registration Manager</h3>
                        <p className="text-xs text-gray-400 font-medium">Configure the standard registration lists available in the flight entry dropdown boxes.</p>
                      </div>

                      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
                        {/* Gliders Section */}
                        <div className="bg-blue-50/10 rounded-2xl p-5 border border-blue-50 space-y-4">
                          <div className="flex items-center gap-2 text-[#4169E1] font-bold">
                            <Plane className="w-5 h-5" />
                            <h4 className="text-sm uppercase tracking-wide">Glider Registrations</h4>
                          </div>

                          {/* Add Form */}
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newGliderReg}
                              onChange={(e) => setNewGliderReg(e.target.value.toUpperCase())}
                              placeholder="e.g. G-CLUB"
                              id="input-new-glider-reg"
                              className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold font-mono focus:ring-2 focus:ring-[#4169E1] focus:border-[#4169E1] transition-all grow uppercase focus:outline-none"
                            />
                            <button
                              onClick={async () => {
                                if (!newGliderReg.trim()) return;
                                const reg = newGliderReg.trim().toUpperCase();
                                if (dropdownSettings.gliderRegs.includes(reg)) {
                                  alert("Registration already exists in the list!");
                                  return;
                                }
                                const updated = [...dropdownSettings.gliderRegs, reg];
                                try {
                                  await setDoc(doc(db, 'settings', 'registrations'), {
                                    ...dropdownSettings,
                                    gliderRegs: updated
                                  });
                                  setNewGliderReg('');
                                  await logAction('ADD_GLIDER_REG', `Added glider registration option: ${reg}`);
                                } catch (err: any) {
                                  alert(`Error saving glider registration: ${err.message}`);
                                }
                              }}
                              className="bg-[#4169E1] hover:bg-blue-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-all shadow-md active:scale-95 shrink-0"
                            >
                              ADD REG
                            </button>
                          </div>

                          {/* List */}
                          <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-xl bg-white divide-y divide-gray-50">
                            {dropdownSettings.gliderRegs.map((reg, index) => {
                              const cost = dropdownSettings.gliderCosts?.[reg] ?? 0;
                              return (
                                <div key={reg} className="px-4 py-2 flex justify-between items-center hover:bg-gray-50/50 gap-4">
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      disabled={index === 0}
                                      onClick={async () => {
                                        if (index === 0) return;
                                        const updated = [...dropdownSettings.gliderRegs];
                                        const temp = updated[index];
                                        updated[index] = updated[index - 1];
                                        updated[index - 1] = temp;
                                        try {
                                          await setDoc(doc(db, 'settings', 'registrations'), {
                                            ...dropdownSettings,
                                            gliderRegs: updated
                                          });
                                          await logAction('REORDER_GLIDER_REGS', `Moved glider registration up: ${reg}`);
                                        } catch (err: any) {
                                          alert(`Error reordering glider registration: ${err.message}`);
                                        }
                                      }}
                                      className="p-1 text-gray-400 hover:text-[#4169E1] disabled:opacity-20 hover:bg-gray-100 rounded transition-all cursor-pointer"
                                      title="Move Up"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      disabled={index === dropdownSettings.gliderRegs.length - 1}
                                      onClick={async () => {
                                        if (index === dropdownSettings.gliderRegs.length - 1) return;
                                        const updated = [...dropdownSettings.gliderRegs];
                                        const temp = updated[index];
                                        updated[index] = updated[index + 1];
                                        updated[index + 1] = temp;
                                        try {
                                          await setDoc(doc(db, 'settings', 'registrations'), {
                                            ...dropdownSettings,
                                            gliderRegs: updated
                                          });
                                          await logAction('REORDER_GLIDER_REGS', `Moved glider registration down: ${reg}`);
                                        } catch (err: any) {
                                          alert(`Error reordering glider registration: ${err.message}`);
                                        }
                                      }}
                                      className="p-1 text-gray-400 hover:text-[#4169E1] disabled:opacity-20 hover:bg-gray-100 rounded transition-all cursor-pointer"
                                      title="Move Down"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                  <span className="font-mono font-bold text-sm text-gray-700">{reg}</span>
                                  <div className="flex items-center gap-1.5 ml-auto border border-gray-150 rounded-lg px-1.5 py-0.5 bg-gray-50/30">
                                    <span className="text-xs text-gray-400 font-bold">$</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={cost || ''}
                                      onChange={async (e) => {
                                        const val = parseFloat(e.target.value) || 0;
                                        const gliderCosts = { ...(dropdownSettings.gliderCosts || {}), [reg]: val };
                                        try {
                                          await setDoc(doc(db, 'settings', 'registrations'), {
                                            ...dropdownSettings,
                                            gliderCosts
                                          });
                                        } catch (err: any) {
                                          console.error("Error saving glider cost:", err);
                                        }
                                      }}
                                      placeholder="0.00"
                                      className="w-16 bg-transparent border-0 text-xs font-extrabold text-right outline-none p-0 focus:ring-0"
                                    />
                                    <span className="text-[10px] text-gray-400 font-bold">/m</span>
                                  </div>
                                  <button
                                    onClick={async () => {
                                      const updated = dropdownSettings.gliderRegs.filter(r => r !== reg);
                                      const gliderCosts = { ...(dropdownSettings.gliderCosts || {}) };
                                      delete gliderCosts[reg];
                                      try {
                                        await setDoc(doc(db, 'settings', 'registrations'), {
                                          ...dropdownSettings,
                                          gliderRegs: updated,
                                          gliderCosts
                                        });
                                        await logAction('REMOVE_GLIDER_REG', `Removed glider registration option: ${reg}`);
                                      } catch (err: any) {
                                        alert(`Error removing glider registration: ${err.message}`);
                                      }
                                    }}
                                    className="p-1 hover:bg-red-50 text-gray-400 hover:text-red-500 rounded-lg transition-colors animate-fade-in"
                                    title="Remove registration option"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              );
                            })}
                            {dropdownSettings.gliderRegs.length === 0 && (
                              <div className="py-8 text-center text-gray-400 text-xs italic font-medium">No glider registrations configured.</div>
                            )}
                          </div>
                        </div>

                        {/* Tugs Section */}
                        <div className="bg-amber-50/10 rounded-2xl p-5 border border-amber-50 space-y-4">
                          <div className="flex items-center gap-2 text-amber-600 font-bold">
                            <Plane className="w-5 h-5 rotate-45" />
                            <h4 className="text-sm uppercase tracking-wide">Tug / Towplane Registrations</h4>
                          </div>

                          {/* Add Form */}
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newTugReg}
                              onChange={(e) => setNewTugReg(e.target.value.toUpperCase())}
                              placeholder="e.g. G-TUG1"
                              id="input-new-tug-reg"
                              className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold font-mono focus:ring-2 focus:ring-[#4169E1] focus:border-[#4169E1] transition-all grow uppercase focus:outline-none"
                            />
                            <button
                              onClick={async () => {
                                if (!newTugReg.trim()) return;
                                const reg = newTugReg.trim().toUpperCase();
                                if (dropdownSettings.tugRegs.includes(reg)) {
                                  alert("Registration already exists in the list!");
                                  return;
                                }
                                const updated = [...dropdownSettings.tugRegs, reg];
                                try {
                                  await setDoc(doc(db, 'settings', 'registrations'), {
                                    ...dropdownSettings,
                                    tugRegs: updated
                                  });
                                  setNewTugReg('');
                                  await logAction('ADD_TUG_REG', `Added tug registration option: ${reg}`);
                                } catch (err: any) {
                                  alert(`Error saving tug registration: ${err.message}`);
                                }
                              }}
                              className="bg-[#4169E1] hover:bg-blue-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-all shadow-md active:scale-95 shrink-0"
                            >
                              ADD REG
                            </button>
                          </div>

                          {/* List */}
                          <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-xl bg-white divide-y divide-gray-50">
                            {dropdownSettings.tugRegs.map((reg, index) => {
                              const cost = dropdownSettings.tugCosts?.[reg] ?? 0;
                              return (
                                <div key={reg} className="px-4 py-2 flex justify-between items-center hover:bg-gray-50/50 gap-4">
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      disabled={index === 0}
                                      onClick={async () => {
                                        if (index === 0) return;
                                        const updated = [...dropdownSettings.tugRegs];
                                        const temp = updated[index];
                                        updated[index] = updated[index - 1];
                                        updated[index - 1] = temp;
                                        try {
                                          await setDoc(doc(db, 'settings', 'registrations'), {
                                            ...dropdownSettings,
                                            tugRegs: updated
                                          });
                                          await logAction('REORDER_TUG_REGS', `Moved tug registration up: ${reg}`);
                                        } catch (err: any) {
                                          alert(`Error reordering tug registration: ${err.message}`);
                                        }
                                      }}
                                      className="p-1 text-gray-400 hover:text-[#4169E1] disabled:opacity-20 hover:bg-gray-100 rounded transition-all cursor-pointer"
                                      title="Move Up"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      disabled={index === dropdownSettings.tugRegs.length - 1}
                                      onClick={async () => {
                                        if (index === dropdownSettings.tugRegs.length - 1) return;
                                        const updated = [...dropdownSettings.tugRegs];
                                        const temp = updated[index];
                                        updated[index] = updated[index + 1];
                                        updated[index + 1] = temp;
                                        try {
                                          await setDoc(doc(db, 'settings', 'registrations'), {
                                            ...dropdownSettings,
                                            tugRegs: updated
                                          });
                                          await logAction('REORDER_TUG_REGS', `Moved tug registration down: ${reg}`);
                                        } catch (err: any) {
                                          alert(`Error reordering tug registration: ${err.message}`);
                                        }
                                      }}
                                      className="p-1 text-gray-400 hover:text-[#4169E1] disabled:opacity-20 hover:bg-gray-100 rounded transition-all cursor-pointer"
                                      title="Move Down"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                  <span className="font-mono font-bold text-sm text-gray-700">{reg}</span>
                                  <div className="flex items-center gap-1.5 ml-auto border border-gray-150 rounded-lg px-1.5 py-0.5 bg-gray-50/30">
                                    <span className="text-xs text-gray-400 font-bold">$</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={cost || ''}
                                      onChange={async (e) => {
                                        const val = parseFloat(e.target.value) || 0;
                                        const tugCosts = { ...(dropdownSettings.tugCosts || {}), [reg]: val };
                                        try {
                                          await setDoc(doc(db, 'settings', 'registrations'), {
                                            ...dropdownSettings,
                                            tugCosts
                                          });
                                        } catch (err: any) {
                                          console.error("Error saving tug cost:", err);
                                        }
                                      }}
                                      placeholder="0.00"
                                      className="w-16 bg-transparent border-0 text-xs font-extrabold text-right outline-none p-0 focus:ring-0"
                                    />
                                    <span className="text-[10px] text-gray-400 font-bold">/m</span>
                                  </div>
                                  <button
                                    onClick={async () => {
                                      const updated = dropdownSettings.tugRegs.filter(r => r !== reg);
                                      const tugCosts = { ...(dropdownSettings.tugCosts || {}) };
                                      delete tugCosts[reg];
                                      try {
                                        await setDoc(doc(db, 'settings', 'registrations'), {
                                          ...dropdownSettings,
                                          tugRegs: updated,
                                          tugCosts
                                        });
                                        await logAction('REMOVE_TUG_REG', `Removed tug registration option: ${reg}`);
                                      } catch (err: any) {
                                        alert(`Error removing tug registration: ${err.message}`);
                                      }
                                    }}
                                    className="p-1 hover:bg-red-50 text-gray-400 hover:text-red-500 rounded-lg transition-colors animate-fade-in"
                                    title="Remove registration option"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              );
                            })}
                            {dropdownSettings.tugRegs.length === 0 && (
                              <div className="py-8 text-center text-gray-400 text-xs italic font-medium">No tug registrations configured.</div>
                            )}
                          </div>
                        </div>

                        {/* Saved Pilots Section */}
                        <div className="bg-emerald-50/10 rounded-2xl p-5 border border-emerald-50 space-y-4">
                          <div className="flex items-center gap-2 text-emerald-600 font-bold">
                            <Users className="w-5 h-5" />
                            <h4 className="text-sm uppercase tracking-wide">Saved Pilots & Crew</h4>
                          </div>

                          {/* Add Form */}
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newPilotName}
                              onChange={(e) => setNewPilotName(e.target.value)}
                              placeholder="e.g. John Doe"
                              id="input-new-pilot"
                              className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all grow focus:outline-none"
                            />
                            <button
                              onClick={async () => {
                                if (!newPilotName.trim()) return;
                                const name = newPilotName.trim();
                                if ((dropdownSettings.pilots || []).some(p => p.toLowerCase() === name.toLowerCase())) {
                                  alert("Pilot already exists in the list!");
                                  return;
                                }
                                const updated = [...(dropdownSettings.pilots || []), name].sort((a, b) => a.localeCompare(b));
                                try {
                                  await setDoc(doc(db, 'settings', 'registrations'), {
                                    ...dropdownSettings,
                                    pilots: updated
                                  });
                                  setNewPilotName('');
                                  await logAction('ADD_PILOT', `Added pilot name option: ${name}`);
                                } catch (err: any) {
                                  alert(`Error saving pilot: ${err.message}`);
                                }
                              }}
                              className="bg-[#4169E1] hover:bg-blue-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-all shadow-md active:scale-95 shrink-0"
                            >
                              ADD PILOT
                            </button>
                          </div>

                          {/* List */}
                          <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-xl bg-white divide-y divide-gray-50">
                            {(dropdownSettings.pilots || []).map((pilot, index) => (
                              <div key={pilot} className="px-4 py-2.5 flex justify-between items-center hover:bg-gray-50/50 gap-4">
                                <span className="font-sans font-bold text-xs text-gray-750">{pilot}</span>
                                <button
                                  onClick={async () => {
                                    const updated = (dropdownSettings.pilots || []).filter(p => p !== pilot);
                                    try {
                                      await setDoc(doc(db, 'settings', 'registrations'), {
                                        ...dropdownSettings,
                                        pilots: updated
                                      });
                                      await logAction('REMOVE_PILOT', `Removed pilot option: ${pilot}`);
                                    } catch (err: any) {
                                      alert(`Error removing pilot name: ${err.message}`);
                                    }
                                  }}
                                  className="p-1 hover:bg-red-50 text-gray-400 hover:text-red-500 rounded-lg transition-colors shrink-0"
                                  title="Remove pilot option"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            ))}
                            {(dropdownSettings.pilots || []).length === 0 && (
                              <div className="py-8 text-center text-gray-400 text-xs italic font-medium">No pilots configured.</div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Default Initializer block */}
                      <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs font-medium text-gray-500">
                        <span>Missing any entries? Reset both lists to default Grampians Soaring Club aircraft configs.</span>
                        <button
                          onClick={async () => {
                            if (window.confirm("Are you sure you want to reset the registration lists to defaults? This will overwrite your current configurations.")) {
                              try {
                                await setDoc(doc(db, 'settings', 'registrations'), {
                                  gliderRegs: ["G-CLUB", "G-BGA1", "G-BGA2", "G-BGA3"],
                                  tugRegs: ["G-TUG1", "G-TUG2", "G-BGAX"]
                                });
                                await logAction('RESET_REG_SETTINGS', "Reset registration dropdown lists to defaults");
                                alert("Successfully reset registration configurations to defaults!");
                              } catch (err: any) {
                                alert(`Error resetting settings: ${err.message}`);
                              }
                            }
                          }}
                          className="text-xs font-bold font-sans text-amber-600 border border-amber-200 bg-white hover:bg-amber-50 px-4 py-2 rounded-xl shadow-sm transition-all active:scale-95 text-center shrink-0"
                        >
                          RESET TO DEFAULTS
                        </button>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6">
                <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-200 flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shadow-inner">
                    <Shield size={28} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-gray-800">Security Audit Trail</div>
                    <p className="text-[11px] text-gray-400 leading-tight mt-1">Every create, update, and delete operation is permanently recorded for regulatory compliance.</p>
                  </div>
                </div>
                <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-200 flex items-center justify-center gap-3 text-center">
                  <div>
                    <div className="text-sm font-bold text-gray-800 uppercase tracking-tighter">Grampians Soaring Club</div>
                    <div className="text-[10px] text-[#4169E1] font-bold font-mono tracking-widest uppercase">Admin Terminal 4.0.0</div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </main>

      {/* Status Bar */}
      <footer className="bg-[#4169E1] text-[9px] sm:text-[10px] px-4 md:px-6 py-2 flex flex-col md:flex-row justify-between items-center text-white font-mono gap-4 overflow-hidden">
        <div className="flex gap-4 items-center shrink-0">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            ACTIVE
          </span>
          <span className="opacity-70">ENTRIES: {flights.length}</span>
          <span className="w-px h-3 bg-white/20"></span>
          <span className="opacity-70 text-blue-100 uppercase font-black">Live Ops Terminal</span>
        </div>

        <div className="flex gap-4 items-center shrink-0">
          <span className="tracking-tighter uppercase font-black italic">Grampians Soaring Club</span>
          <span className="w-px h-3 bg-white/20"></span>
          <span className="tracking-widest hidden sm:inline text-[8px] uppercase">Ararat, Victoria AU</span>
        </div>
      </footer>

      {/* Custom Finalise Confirmation Modal with Glider summary */}
      <AnimatePresence>
        {showFinaliseModal && (
          <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white rounded-3xl shadow-2xl border border-gray-100 max-w-lg w-full overflow-hidden p-6 space-y-6"
            >
              {/* Header */}
              <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
                <div className="bg-[#4169E1]/10 p-2.5 rounded-2xl text-[#4169E1]">
                  <CheckCircle2 size={24} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight font-sans">Finalise Daily Flight Sheet</h3>
                  <p className="text-xs text-gray-400 font-medium font-sans">Verify daily aircraft utilization times before archiving</p>
                </div>
              </div>

              {/* Stats & Summary Grid */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Glider Daily Times Summary */}
                  <div className="bg-gray-50/50 rounded-2xl p-4 border border-gray-100 space-y-3">
                    <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest font-sans">
                      Glider Daily Summary
                    </div>
                    <div className="space-y-2">
                      {(() => {
                        const sums = computeGliderSummary(flights);
                        const counts = computeGliderFlightCount(flights);
                        const keys = Object.keys(sums);
                        if (keys.length === 0) {
                          return (
                            <div className="py-3 text-center text-xs italic text-gray-400 bg-white rounded-xl border border-dashed border-gray-150">
                              No glider times logged.
                            </div>
                          );
                        }
                        return keys.map(reg => (
                          <div key={reg} className="bg-white border border-[#4169E1]/10 rounded-xl p-2.5 flex items-center justify-between shadow-3xs">
                            <span className="text-xs font-black text-[#4169E1] font-mono">{reg}</span>
                            <div className="flex items-center gap-1.5 font-sans">
                              <Duration ms={sums[reg]} className="text-xs text-gray-800" />
                              <span className="text-gray-300 text-[10px]">|</span>
                              <span className="text-[10px] font-bold text-gray-400">{counts[reg]} {counts[reg] === 1 ? 'flt' : 'flts'}</span>
                            </div>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>

                  {/* Tug Daily Times Summary */}
                  <div className="bg-gray-50/50 rounded-2xl p-4 border border-gray-100 space-y-3">
                    <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest font-sans">
                      Tug Daily Summary
                    </div>
                    <div className="space-y-2">
                      {(() => {
                        const sums = computeTugSummary(flights);
                        const counts = computeTugFlightCount(flights);
                        const keys = Object.keys(sums);
                        if (keys.length === 0) {
                          return (
                            <div className="py-3 text-center text-xs italic text-gray-400 bg-white rounded-xl border border-dashed border-gray-150">
                              No tug times logged.
                            </div>
                          );
                        }
                        return keys.map(reg => (
                          <div key={reg} className="bg-white border border-rose-100 rounded-xl p-2.5 flex items-center justify-between shadow-3xs">
                            <span className="text-xs font-black text-rose-600 font-mono">{reg}</span>
                            <div className="flex items-center gap-1.5 font-sans">
                              <Duration ms={sums[reg]} className="text-xs text-gray-800" />
                              <span className="text-gray-300 text-[10px]">|</span>
                              <span className="text-[10px] font-bold text-gray-400">{counts[reg]} {counts[reg] === 1 ? 'flt' : 'flts'}</span>
                            </div>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                </div>

                <div className="bg-amber-50/30 border border-amber-100 rounded-2xl p-4 flex gap-3 text-amber-800">
                  <AlertCircle size={18} className="shrink-0 mt-0.5 animate-pulse" />
                  <div className="space-y-1">
                    <span className="text-xs font-bold uppercase tracking-tight font-sans">Archiving Operations Board</span>
                    <p className="text-[11px] text-amber-700/80 leading-snug font-sans">
                      This will store today's active flight log of <strong>{flights.length}</strong> records into the historical archives and clear the live board. This action is final.
                    </p>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowFinaliseModal(false)}
                  className="flex-1 px-4 py-3 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-50 active:scale-95 transition-all text-center uppercase shadow-xs font-sans cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmArchiveSheet}
                  className="flex-1 px-4 py-3 bg-[#4169E1] hover:bg-[#2B4492] text-white rounded-xl text-xs font-bold active:scale-95 transition-all text-center uppercase shadow-lg shadow-blue-100 font-sans cursor-pointer"
                >
                  Archive Today's Sheet
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeRemarksFlightId && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white rounded-3xl shadow-2xl border border-gray-100 max-w-md w-full overflow-hidden p-6 space-y-4"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-gray-150 pb-3">
                <div className="flex items-center gap-2">
                  <div className="bg-[#4169E1]/10 p-2 rounded-xl text-[#4169E1]">
                    <MessageSquare size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-gray-900 uppercase tracking-tight font-sans">Edit Remarks</h3>
                    <p className="text-[10px] text-gray-400 font-medium font-sans">
                      Flight #{flights.find(f => f.id === activeRemarksFlightId)?.index || ''} remarks
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveRemarksFlightId(null)}
                  className="p-1 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Text Area */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider font-sans">Remarks Content</label>
                <textarea
                  value={remarksInputText}
                  onChange={(e) => setRemarksInputText(e.target.value)}
                  placeholder="Enter custom remarks (e.g., student launch, crosswind training, aero retrieve)..."
                  rows={4}
                  className="w-full bg-slate-50/50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-[#4169E1] focus:ring-1 focus:ring-[#4169E1] transition-all resize-none"
                  autoFocus
                />
              </div>

              {/* Actions */}
              <div className="flex gap-2.5 pt-1.5 justify-end">
                <button
                  type="button"
                  onClick={() => setActiveRemarksFlightId(null)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-bold text-gray-500 hover:bg-slate-50 active:scale-95 transition-all text-center uppercase font-sans cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await updateFlight(activeRemarksFlightId, { remarks: remarksInputText });
                    setActiveRemarksFlightId(null);
                  }}
                  className="px-4 py-2 bg-[#4169E1] hover:bg-[#2B4492] text-white rounded-xl text-xs font-bold active:scale-95 transition-all text-center uppercase shadow-md shadow-blue-100 font-sans cursor-pointer"
                >
                  Save Remarks
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showChangeLogModal && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white rounded-3xl shadow-2xl border border-gray-100 max-w-lg w-full overflow-hidden p-6 space-y-4 flex flex-col max-h-[85vh]"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-gray-150 pb-3 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="bg-[#4169E1]/10 p-2 rounded-xl text-[#4169E1]">
                    <ClipboardList size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-gray-900 uppercase tracking-tight font-sans">System Change Log</h3>
                    <p className="text-[10px] text-gray-400 font-medium font-sans">
                      Developer activity and feature log updates
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowChangeLogModal(false)}
                  className="p-1 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Devlog Timeline Content */}
              <div className="overflow-y-auto space-y-5 pr-1 py-1 flex-1 scrollbar-thin select-none">
                {/* Release v4.0.0 */}
                <div className="relative pl-5 border-l-2 border-blue-500/35 space-y-2">
                  <div className="absolute -left-[6px] top-1.5 w-2.5 h-2.5 rounded-full bg-blue-600 border-2 border-white ring-4 ring-blue-100 animate-pulse"></div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-gray-800 font-sans tracking-tight">v4.0.0 (June 2026)</span>
                    <span className="text-[8px] bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full font-black uppercase tracking-wider font-mono">Current Release</span>
                  </div>
                  <p className="text-[10px] text-gray-500 font-bold font-sans italic leading-none">The Safety & Quality Release</p>
                  <ul className="space-y-1.5 text-[11px] text-gray-600 font-medium list-disc list-inside pl-1 leading-relaxed">
                    <li>
                      <span className="font-extrabold text-amber-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[SAFETY]</span>
                      <strong className="text-gray-900">Undo Glider Land Option:</strong> Added a prompt-guarded undo function under landed gliders, preventing accidental double-taps on landing sequences.
                    </li>
                    <li>
                      <span className="font-extrabold text-blue-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[FEATURE]</span>
                      <strong className="text-gray-900">Autocomplete Pilot Dropdowns:</strong> Upgraded raw inputs to predictive combobox selectors (<code className="font-mono bg-slate-50 px-1 py-0.5 rounded text-[10px]">PilotSelect</code>) allowing typing with auto-matching.
                    </li>
                    <li>
                      <span className="font-extrabold text-indigo-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[UI-REFINEMENT]</span>
                      <strong className="text-gray-900">Focused remarks Modal:</strong> Implemented floating modal layers for clean editing of custom notes and pilot commentary.
                    </li>
                    <li>
                      <span className="font-extrabold text-emerald-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[PERSISTENCE]</span>
                      <strong className="text-gray-900">Firestore Cloud Sync:</strong> Linked all operations to persistent state layers enabling multiple tablets to sync concurrently in-cockpit.
                    </li>
                  </ul>
                </div>

                {/* Release v3.2.0 */}
                <div className="relative pl-5 border-l-2 border-gray-200 space-y-2">
                  <div className="absolute -left-[6px] top-1.5 w-2.5 h-2.5 rounded-full bg-gray-400 border-2 border-white ring-4 ring-gray-100"></div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-gray-800 font-sans tracking-tight">v3.2.0 (May 2026)</span>
                    <span className="text-[8px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full font-black uppercase tracking-wider font-mono">Operations</span>
                  </div>
                  <p className="text-[10px] text-gray-400 font-bold font-sans italic leading-none">Operational Logistics & Metrics</p>
                  <ul className="space-y-1.5 text-[11px] text-gray-500 font-medium list-disc list-inside pl-1 leading-relaxed">
                    <li>
                      <span className="font-extrabold text-emerald-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[METRICS]</span>
                      <strong className="text-gray-700">Dynamic Meteorological Sync:</strong> Automated extraction of local Ararat (YARA) wind, humidity, and barometric conditions.
                    </li>
                    <li>
                      <span className="font-extrabold text-blue-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[LOGISTICS]</span>
                      <strong className="text-gray-700">Tug & Tow Lifecycle Controllers:</strong> Re-engineered timing sequences for single-click launches and tug released state-changes.
                    </li>
                    <li>
                      <span className="font-extrabold text-indigo-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[COSTINGS]</span>
                      <strong className="text-gray-700">Automated Financial Summaries:</strong> Connected pilot flight duration timers dynamically with active tow-plane height values to calculate exact GSC billing files.
                    </li>
                  </ul>
                </div>

                {/* Release v3.0.0 */}
                <div className="relative pl-5 border-l-2 border-gray-200 space-y-2">
                  <div className="absolute -left-[6px] top-1.5 w-2.5 h-2.5 rounded-full bg-gray-400 border-2 border-white ring-4 ring-gray-100"></div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-gray-800 font-sans tracking-tight">v3.0.0 (April 2026)</span>
                    <span className="text-[8px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full font-black uppercase tracking-wider font-mono font-sans">Core Archive</span>
                  </div>
                  <p className="text-[10px] text-gray-400 font-bold font-sans italic leading-none">The Records & Export Update</p>
                  <ul className="space-y-1.5 text-[11px] text-gray-500 font-medium list-disc list-inside pl-1 leading-relaxed">
                    <li>
                      <span className="font-extrabold text-indigo-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[EXPORT]</span>
                      <strong className="text-gray-700">Official PDF Reports:</strong> Engineered scalable vector generation to print standardized daily logs for insurance and CAA audits.
                    </li>
                    <li>
                      <span className="font-extrabold text-blue-600 mr-1 uppercase text-[9px] font-mono tracking-wider">[ARCHIVE]</span>
                      <strong className="text-gray-700">Historical Log Vault:</strong> Built responsive search filters with secondary table layouts for cross-referencing previous flight logbooks.
                    </li>
                  </ul>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex pt-1.5 border-t border-gray-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowChangeLogModal(false)}
                  className="w-full py-2.5 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-sans font-black tracking-widest text-center uppercase shadow-md active:scale-[0.98] transition-all cursor-pointer"
                >
                  Close Log
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Time Edit Popup Window Modal */}
      <AnimatePresence>
        {pendingTime && (() => {
          const editingFlight = pendingTime.isArchive 
            ? editingArchiveData?.flights.find(f => f.id === pendingTime.id)
            : flights.find(f => f.id === pendingTime.id);
          const fieldLabel = 
            pendingTime.field === 'takeoffTime' ? 'Take Off Time' :
            pendingTime.field === 'releaseTime' ? 'Release / Tug Land Time' :
            pendingTime.field === 'landingTime' ? 'Glider Landing Time' : 'Time';
            
          return (
            <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white rounded-3xl shadow-2xl border border-gray-100 max-w-md w-full overflow-hidden p-6 space-y-6"
              >
                {/* Header */}
                <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
                  <div className="bg-[#4169E1]/10 p-2.5 rounded-2xl text-[#4169E1]">
                    <Clock size={24} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight font-sans truncate">
                      Edit {fieldLabel}
                    </h3>
                    <p className="text-xs text-gray-400 font-medium font-sans truncate">
                      {editingFlight ? (
                        <>
                          Flight #{editingFlight.index || '?'} • Glider <span className="font-mono text-blue-600 font-bold">{editingFlight.gliderReg || '-'}</span> {editingFlight.pilotName ? `• ${editingFlight.pilotName}` : ''}
                        </>
                      ) : (
                        'Adjust flight event timestamp'
                      )}
                    </p>
                  </div>
                  <button 
                    onClick={() => setPendingTime(null)}
                    className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Input Field */}
                <div className="flex flex-col items-center justify-center space-y-5">
                  <div className="w-full relative">
                    <input
                      type="time"
                      value={pendingTime.value}
                      onChange={(e) => handleTimeChange(pendingTime.id, pendingTime.field, e.target.value)}
                      className="text-3xl font-mono font-bold text-center border-2 border-blue-500 rounded-2xl px-4 py-3 bg-blue-50/20 text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-500 w-full"
                    />
                  </div>

                  {/* Preset Adjustments */}
                  <div className="w-full space-y-2">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block text-center">
                      Quick Adjustments (Minutes)
                    </span>
                    <div className="grid grid-cols-6 gap-1.5">
                      <button
                        type="button"
                        onClick={() => adjustPendingTime(-30)}
                        className="bg-red-50 hover:bg-red-100 text-red-600 font-mono font-bold text-xs py-1.5 rounded-lg border border-red-200 transition-colors cursor-pointer"
                        title="Minus 30 minutes"
                      >
                        -30
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustPendingTime(-10)}
                        className="bg-red-50 hover:bg-red-100 text-red-600 font-mono font-bold text-xs py-1.5 rounded-lg border border-red-200 transition-colors cursor-pointer"
                        title="Minus 10 minutes"
                      >
                        -10
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustPendingTime(-1)}
                        className="bg-red-50 hover:bg-red-100 text-red-600 font-mono font-bold text-xs py-1.5 rounded-lg border border-red-200 transition-colors cursor-pointer"
                        title="Minus 1 minute"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustPendingTime(1)}
                        className="bg-emerald-50 hover:bg-emerald-100 text-emerald-600 font-mono font-bold text-xs py-1.5 rounded-lg border border-emerald-200 transition-colors cursor-pointer"
                        title="Plus 1 minute"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustPendingTime(10)}
                        className="bg-emerald-50 hover:bg-emerald-100 text-emerald-600 font-mono font-bold text-xs py-1.5 rounded-lg border border-emerald-200 transition-colors cursor-pointer"
                        title="Plus 10 minutes"
                      >
                        +10
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustPendingTime(30)}
                        className="bg-emerald-50 hover:bg-emerald-100 text-emerald-600 font-mono font-bold text-xs py-1.5 rounded-lg border border-emerald-200 transition-colors cursor-pointer"
                        title="Plus 30 minutes"
                      >
                        +30
                      </button>
                    </div>
                  </div>

                  {/* Actions to Set to Now / Clear */}
                  <div className="w-full grid grid-cols-2 gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nowStr = new Date().toTimeString().substring(0, 5);
                        setPendingTime({ ...pendingTime, value: nowStr });
                      }}
                      className="bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Clock size={14} />
                      Set to Now
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingTime({ ...pendingTime, value: "" });
                      }}
                      className="bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 py-2.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 size={14} />
                      Clear Time
                    </button>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex gap-3 border-t border-gray-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setPendingTime(null)}
                    className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 py-3 rounded-2xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmTimeChange}
                    className="flex-1 bg-[#4169E1] hover:bg-[#2B4492] text-white py-3 rounded-2xl text-xs font-black uppercase tracking-wider transition-colors shadow-lg shadow-blue-100 cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      <datalist id="pilots-datalist">
        {(dropdownSettings.pilots || []).map((p: string) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </div>
  );
}
