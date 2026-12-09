import { submitCitizenSOS } from "./api";

export interface QueuedSOS {
  client_submission_id: string;
  category: string;
  description: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  location_source: string;
  gps_accuracy_m?: number;
  image_data?: string;
  severity: string;
  queued_at: string;
  retry_count: number;
  delivery_status: "QUEUED_LOCALLY" | "SYNCING" | "DELIVERED" | "FAILED";
  tracking_id?: string;
  last_error?: string;
}

const DB_NAME = "cityverse_offline_db";
const DB_VERSION = 1;
const SOS_STORE = "sos_queue";
const FACILITY_STORE = "cached_facilities";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SOS_STORE)) {
        db.createObjectStore(SOS_STORE, { keyPath: "client_submission_id" });
      }
      if (!db.objectStoreNames.contains(FACILITY_STORE)) {
        db.createObjectStore(FACILITY_STORE, { keyPath: "cache_key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineSOS(item: Omit<QueuedSOS, "queued_at" | "retry_count" | "delivery_status">): Promise<QueuedSOS> {
  const record: QueuedSOS = {
    ...item,
    queued_at: new Date().toISOString(),
    retry_count: 0,
    delivery_status: "QUEUED_LOCALLY",
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOS_STORE, "readwrite");
    tx.objectStore(SOS_STORE).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listQueuedSOS(): Promise<QueuedSOS[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SOS_STORE, "readonly");
      const req = tx.objectStore(SOS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as QueuedSOS[]).sort((a, b) => b.queued_at.localeCompare(a.queued_at)));
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function updateQueuedSOS(record: QueuedSOS): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOS_STORE, "readwrite");
    tx.objectStore(SOS_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function syncOfflineSOSQueue(): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }
  const items = await listQueuedSOS();
  let synced = 0;
  let failed = 0;
  for (const item of items) {
    if (item.delivery_status === "DELIVERED") continue;
    try {
      await updateQueuedSOS({ ...item, delivery_status: "SYNCING" });
      const res = await submitCitizenSOS({
        category: item.category,
        description: item.description,
        latitude: item.latitude,
        longitude: item.longitude,
        address: item.address,
        location_source: item.location_source,
        gps_accuracy_m: item.gps_accuracy_m,
        image_data: item.image_data,
        severity: item.severity,
        client_submission_id: item.client_submission_id,
      });
      await updateQueuedSOS({
        ...item,
        delivery_status: "DELIVERED",
        tracking_id: res.tracking_id,
      });
      synced++;
    } catch (err: any) {
      await updateQueuedSOS({
        ...item,
        delivery_status: "FAILED",
        retry_count: item.retry_count + 1,
        last_error: err?.message || "Sync failed",
      });
      failed++;
    }
  }
  return { synced, failed };
}

export async function cacheFacilitiesLocally(cacheKey: string, data: any): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(FACILITY_STORE, "readwrite");
    tx.objectStore(FACILITY_STORE).put({ cache_key: cacheKey, data, cached_at: new Date().toISOString() });
  } catch {
    // ignore
  }
}

export async function getCachedFacilitiesLocally(cacheKey: string): Promise<{ data: any; cached_at: string } | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(FACILITY_STORE, "readonly");
      const req = tx.objectStore(FACILITY_STORE).get(cacheKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
