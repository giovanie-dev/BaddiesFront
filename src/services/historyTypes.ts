import type { EncryptedData } from "./cryptoService";
import type { Evaluation } from "../evaluation/EvalContext";
//  clé protegée par le mdp ett clé de récup
export type EncryptedKeys = {
    password : EncryptedData,
    // clé de récuperation
    recovery : EncryptedData
}

// historique chifré
export type EncryptedHistory = {
    id : "history",
    dataVersion: string,
    encryptedHistory : EncryptedData,
    encryptedFormat?: 1 | 2,
    protectedKey?:  EncryptedKeys

}


// évaluation non chifrée
export type HistoryEvaluation = {
    id: string;
    date: string;
    evaluation?: Evaluation;
    solutions: {
        id: string;
        label: string;
        description: string;
    }[];
    // identifiant du propriétaire
    ownerId?: string | null;
};

export type LegacyHistory = {
    indexedDbData: unknown[];
    localStorageData: string | null;
    records: HistoryEvaluation[];
};

export type StoredHistory = {
    id: "history";
    revision: string;
    payload: EncryptedData;
    format?: 1 | 2;
    keys?: EncryptedKeys;
};

export type HistoryVaultStatus =
    "empty" | "legacy" | "locked" | "unlocked";

export type HistorySession = {
    secret: string;
    ownerId: string | null;
    dataVersion: string;
    records: HistoryEvaluation[];
};

export type PreparedHistoryRecovery = {
    code: string;
    activate: () => Promise<void>;
};