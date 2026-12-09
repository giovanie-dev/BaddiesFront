import type { EncryptedHistory, StoredHistory } from "./historyTypes";
import type { LegacyHistory } from "./historyTypes";

// Responsable de la communication avec IndexedDB
const databaseName = "baddies-history";
const oldStore = "episodes";
const encryptedStore = "encrypted-history";

let connection: Promise<IDBDatabase> | undefined;
// Ouvrir la base de données
export function openDB(): Promise<IDBDatabase> {
  if (connection) {
    return connection;
  }
  connection = new Promise<IDBDatabase>(function (resolve, reject) {
    let blocked = false;

    const request = indexedDB.open(databaseName, 2);

    // Création ou changement de version de la BDD
    request.onupgradeneeded = function () {
      const db = request.result;

      if (!db.objectStoreNames.contains(oldStore)) {
        db.createObjectStore(oldStore, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(encryptedStore)) {
        db.createObjectStore(encryptedStore, { keyPath: "id" });
      }
    };

    // Ouverture réussie
    request.onsuccess = function () {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = function () {
        connection = undefined;
        db.close();
      };

      db.onclose = function () {
        connection = undefined;
      };

      resolve(db);
    };

    request.onblocked = function () {
      blocked = true;
      reject(new Error("Ferme les autres onglets BADDIES puis réessaie."));
    };

    // Échec de l'ouverture
    request.onerror = function () {
      reject(request.error);
    };
  }).catch(function (error) {
    connection = undefined;
    throw error;
  });

  return connection;
}
async function openTransaction(
  storeNames: string | string[],
  mode: IDBTransactionMode,
): Promise<IDBTransaction> {
  const currentConnection = openDB();
  const db = await currentConnection;

  try {
    return db.transaction(storeNames, mode);
  } catch (error) {
    if (error instanceof DOMException && error.name === "InvalidStateError") {
      if (connection === currentConnection) {
        connection = undefined;
      }

      const newDb = await openDB();

      return newDb.transaction(storeNames, mode);
    }

    throw error;
  }
}
async function createTransaction<Type>(
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<Type>,
) {
  const transaction = await openTransaction(storeName, mode);

  const store = transaction.objectStore(storeName);

  const request = action(store);

  return new Promise<Type>(function (resolve, reject) {
    transaction.oncomplete = function () {
      resolve(request.result);
    };

    transaction.onerror = function () {
      reject(transaction.error);
    };

    transaction.onabort = function () {
      reject(transaction.error);
    };
  });
}

export async function readHistory(): Promise<EncryptedHistory | undefined> {
  const storedHistory = await createTransaction<StoredHistory | undefined>(
    encryptedStore,
    "readonly",
    function (store) {
      return store.get("history");
    },
  );

  if (!storedHistory) {
    return undefined;
  }

  return convertStoredHistory(storedHistory);
}
export async function saveHistory(
  data: EncryptedHistory,
  expectedVersion: string | undefined,
  legacyHistory?: LegacyHistory,
): Promise<void> {
  const transaction = await openTransaction(
    [encryptedStore, oldStore],
    "readwrite",
  );

  return new Promise<void>(function (resolve, reject) {
    const encryptedObjectStore = transaction.objectStore(encryptedStore);
    const oldObjectStore = transaction.objectStore(oldStore);

    const currentRequest = encryptedObjectStore.get("history");
    const oldRequest = oldObjectStore.getAll();

    let completedRequests = 0;

    function writeHistory() {
      completedRequests++;

      if (completedRequests !== 2) {
        return;
      }

      const currentHistory = currentRequest.result;

      // Vérifier la version
      if (currentHistory?.revision !== expectedVersion) {
        transaction.abort();
        return;
      }

      // Vérifier les anciennes données
      if (legacyHistory) {
        if (
          JSON.stringify(oldRequest.result) !==
            JSON.stringify(legacyHistory.indexedDbData) ||
          localStorage.getItem("historique") !== legacyHistory.localStorageData
        ) {
          transaction.abort();
          return;
        }
      }

      // Enregistrer les données chiffrées
      encryptedObjectStore.put(convertEncryptedHistory(data));

      // Supprimer les anciennes données IndexedDB
      if (legacyHistory) {
        oldObjectStore.clear();
      }
    }

    currentRequest.onsuccess = writeHistory;
    oldRequest.onsuccess = writeHistory;

    transaction.oncomplete = function () {
      if (
        legacyHistory &&
        localStorage.getItem("historique") === legacyHistory.localStorageData
      ) {
        localStorage.removeItem("historique");
      }

      resolve();
    };

    transaction.onerror = function () {
      reject(transaction.error);
    };

    transaction.onabort = function () {
      reject(
        transaction.error ??
          new Error(
            "L'historique a changé ou l'enregistrement a été interrompu.",
          ),
      );
    };
  });
}

export async function deleteHistory(): Promise<void> {
  await createTransaction(encryptedStore, "readwrite", function (store) {
    return store.delete("history");
  });
}

export async function readOldHistory(): Promise<unknown[]> {
  return await createTransaction<unknown[]>(
    oldStore,
    "readonly",
    function (store) {
      return store.getAll();
    },
  );
}

export function convertStoredHistory(
  storedHistory: StoredHistory,
): EncryptedHistory {
  return {
    id: storedHistory.id,
    dataVersion: storedHistory.revision,
    encryptedHistory: storedHistory.payload,
    encryptedFormat: storedHistory.format,
    protectedKey: storedHistory.keys,
  };
}

function convertEncryptedHistory(
  encryptedHistory: EncryptedHistory,
): StoredHistory {
  return {
    id: encryptedHistory.id,
    revision: encryptedHistory.dataVersion,
    payload: encryptedHistory.encryptedHistory,
    format: encryptedHistory.encryptedFormat,
    keys: encryptedHistory.protectedKey,
  };
  // À compléter
}
