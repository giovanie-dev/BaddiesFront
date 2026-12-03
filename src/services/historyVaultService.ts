
import { readHistory, readOldHistory, saveHistory } from "./database";
import { getLegacyHistory } from "./historyMigration";
import { validateHistory } from "./historyValidation";
import { encryptData, decryptData } from "./cryptoService";
import { askHistoryAccess, finishHistoryAccess } from "./historyAccess";

import type {
    HistorySession,
    HistoryVaultStatus,
    HistoryEvaluation,
    EncryptedHistory,
    EncryptedKeys,
    LegacyHistory,
    PreparedHistoryRecovery
} from "./historyTypes";


// ÉVÉNEMENTS

export const HISTORY_VAULT_CHANGED = "baddies:history-vault-changed";
export const HISTORY_VAULT_LOCKED = "baddies:history-vault-locked";


// VARIABLES

let session: HistorySession | null = null;
let generation = 0;

let operations: Promise<unknown> = Promise.resolve();


// GESTION DES OPÉRATIONS

export function exclusive<Type>(
    operation: () => Promise<Type>
): Promise<Type> {

    const next = operations.then(operation, operation);

    operations = next.catch(function() {
        return undefined;
    });

    return next;
}


// COMMUNICATION AVEC REACT

export function notifyHistoryChanged(): void {

    window.dispatchEvent(
        new Event(HISTORY_VAULT_CHANGED)
    );
}


// COMMUNICATION ENTRE LES ONGLETS

const channel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("baddies-history-vault")
    : null;

if (channel) {
    channel.onmessage = function() {
        lockHistory();
    };
}


// RÉCUPÉRER LE PROPRIÉTAIRE ACTUEL

export function getCurrentOwner(): string | null {

    if (!localStorage.getItem("token")) {
        return null;
    }

    try {
        const user = JSON.parse(
            localStorage.getItem("user") ?? "null"
        );

        if (user?.id != null) {
            return String(user.id);
        }

        return null;

    } catch {
        return null;
    }
}


// VERROUILLER L'HISTORIQUE

export function lockHistory(): void {

    session = null;
    generation++;

    finishHistoryAccess(true);

    notifyHistoryChanged();

    window.dispatchEvent(
        new Event(HISTORY_VAULT_LOCKED)
    );
}


// RÉCUPÉRER LA GÉNÉRATION

export function getGeneration(): number {
    return generation;
}


// VÉRIFIER LE DÉVERROUILLAGE

export function isHistoryUnlocked(): boolean {

    if (session === null) {
        return false;
    }

    return session.ownerId === getCurrentOwner();
}


// ERREUR PERSONNALISÉE

export class HistoryLockedError extends Error {

    constructor() {
        super("Déverrouille ton historique avec ton mot de passe local.");
    }
}


// VÉRIFIER LA SESSION

export function checkSession(): HistorySession {

    if (session && session.ownerId !== getCurrentOwner()) {
        lockHistory();
    }

    if (session === null) {
        throw new HistoryLockedError();
    }

    return session;
}


// VÉRIFIER QU'UNE OPÉRATION EST TOUJOURS AUTORISÉE

export function checkOperation(
    expectedGeneration: number,
    ownerId: string | null
): void {

    if (expectedGeneration !== generation ||
        ownerId !== getCurrentOwner()) {

        throw new HistoryLockedError();
    }
}


// RÉCUPÉRER LE STATUT DE L'HISTORIQUE

export async function getHistoryVaultStatus(): Promise<HistoryVaultStatus> {

    if (session && session.ownerId !== getCurrentOwner()) {
        lockHistory();
    }

    if (session) {
        return "unlocked";
    }

    const history = await readHistory();

    if (history) {
        return "locked";
    }

    const oldHistory = await readOldHistory();

    if (oldHistory.length > 0 ||
        localStorage.getItem("historique")) {

        return "legacy";
    }

    return "empty";
}


// GÉNÉRER UNE CLÉ SECRÈTE

export function generateSecret(): string {

    const bytes = crypto.getRandomValues(
        new Uint8Array(32)
    );

    return btoa(String.fromCharCode(...bytes));
}


// GÉNÉRER UN CODE DE RÉCUPÉRATION

export function generateRecoveryCode(): string {

    const bytes = crypto.getRandomValues(
        new Uint8Array(32)
    );

    let code = "";

    for (const byte of bytes) {
        code += byte.toString(16).padStart(2, "0");
    }

    const groups = code.toUpperCase().match(/.{8}/g);

    if (!groups) {
        throw new Error("Impossible de générer le code.");
    }

    return groups.join("-");
}


// NORMALISER LE CODE DE RÉCUPÉRATION

export function normalizeRecoveryCode(code: string): string {

    const normalizedCode = code
        .replace(/[\s-]/g, "")
        .toUpperCase();

    if (!/^[A-F0-9]{64}$/.test(normalizedCode)) {
        throw new Error("Le code de récupération est invalide.");
    }

    return normalizedCode;
}


// VÉRIFIER LA CLÉ SECRÈTE

export function validateSecret(value: unknown): string {

    if (typeof value !== "string" ||
        !/^[A-Za-z0-9+/]{43}=$/.test(value)) {

        throw new Error("La clé de l'historique est invalide.");
    }

    return value;
}


// RÉCUPÉRER LES CLÉS PROTÉGÉES

export function getProtectedKeys(
    history: EncryptedHistory
): EncryptedKeys | undefined {

    if (history.encryptedFormat === undefined ||
        history.encryptedFormat === 1) {

        return undefined;
    }

    if (history.encryptedFormat !== 2 ||
        !history.protectedKey?.password ||
        !history.protectedKey?.recovery) {

        throw new Error("La protection de l'historique est invalide.");
    }

    return history.protectedKey;
}


// VÉRIFIER L'EXISTENCE D'UN CODE DE RÉCUPÉRATION

export async function hasHistoryRecovery(): Promise<boolean> {

    const history = await readHistory();

    if (!history) {
        return false;
    }

    return getProtectedKeys(history) !== undefined;
}


// ENREGISTRER LE COFFRE

export async function commitHistory(
    history: EncryptedHistory,
    expectedVersion: string | undefined,
    legacyHistory?: LegacyHistory
): Promise<void> {

    await saveHistory(
        history,
        expectedVersion,
        legacyHistory
    );

    channel?.postMessage("changed");
}


// INITIALISER LA SESSION

export function startHistorySession(
    secret: string,
    ownerId: string | null,
    dataVersion: string,
    records: HistoryEvaluation[]
): void {

    session = {
        secret,
        ownerId,
        dataVersion,
        records
    };

    notifyHistoryChanged();
}


// PRÉPARER L'ACTIVATION DU COFFRE

export function prepareActivation(
    code: string,
    secret: string,
    records: HistoryEvaluation[],
    history: EncryptedHistory,
    expectedVersion: string | undefined,
    legacyHistory: LegacyHistory | undefined,
    expectedGeneration: number,
    ownerId: string | null
): PreparedHistoryRecovery {

    let activated = false;

    return {
        code,

        activate: function() {

            return exclusive(async function() {

                if (activated) {
                    throw new Error("Ce code a déjà été activé.");
                }

                checkOperation(expectedGeneration, ownerId);

                await commitHistory(
                    history,
                    expectedVersion,
                    legacyHistory
                );

                checkOperation(expectedGeneration, ownerId);

                activated = true;

                startHistorySession(
                    secret,
                    ownerId,
                    history.dataVersion,
                    records
                );
            });
        }
    };
}


// CRÉER L'HISTORIQUE CHIFFRÉ

export function createHistoryVault(
    password: string
): Promise<PreparedHistoryRecovery> {

    const expectedGeneration = generation;
    const ownerId = getCurrentOwner();

    return exclusive(async function() {

        checkOperation(expectedGeneration, ownerId);

        if (await readHistory()) {
            throw new Error("Une protection existe déjà.");
        }

        const legacyHistory = await getLegacyHistory();

        const secret = generateSecret();
        const code = generateRecoveryCode();

        const passwordAccess = await encryptData(
            secret,
            password
        );

        const recoveryAccess = await encryptData(
            secret,
            normalizeRecoveryCode(code)
        );

        const encryptedHistory = await encryptData(
            legacyHistory.records,
            secret
        );

        validateHistory(
            await decryptData(encryptedHistory, secret)
        );

        checkOperation(expectedGeneration, ownerId);

        const history: EncryptedHistory = {
            id: "history",
            dataVersion: crypto.randomUUID(),
            encryptedHistory,
            encryptedFormat: 2,
            protectedKey: {
                password: passwordAccess,
                recovery: recoveryAccess
            }
        };

        return prepareActivation(
            code,
            secret,
            legacyHistory.records,
            history,
            undefined,
            legacyHistory,
            expectedGeneration,
            ownerId
        );
    });
}


// DÉVERROUILLER L'HISTORIQUE

export function unlockHistoryVault(
    password: string
): Promise<void> {

    const expectedGeneration = generation;
    const ownerId = getCurrentOwner();

    return exclusive(async function() {

        checkOperation(expectedGeneration, ownerId);

        let history = await readHistory();

        if (!history) {
            throw new Error("Aucun historique protégé.");
        }

        const keys = getProtectedKeys(history);

        let secret = password;

        if (keys) {
            secret = validateSecret(
                await decryptData(keys.password, password)
            );
        }

        const records = validateHistory(
            await decryptData(
                history.encryptedHistory,
                secret
            )
        );

        const legacyHistory = await getLegacyHistory();

        for (const record of legacyHistory.records) {

            const duplicate = records.find(function(item) {
                return item.id === record.id;
            });

            if (!duplicate) {
                records.push(record);
            }
        }

        checkOperation(expectedGeneration, ownerId);

        if (legacyHistory.indexedDbData.length > 0 ||
            legacyHistory.localStorageData) {

            const expectedVersion = history.dataVersion;

            const encryptedHistory = await encryptData(
                records,
                secret
            );

            checkOperation(expectedGeneration, ownerId);

            history = {
                ...history,
                dataVersion: crypto.randomUUID(),
                encryptedHistory
            };

            await commitHistory(
                history,
                expectedVersion,
                legacyHistory
            );
        }

        checkOperation(expectedGeneration, ownerId);

        startHistorySession(
            secret,
            ownerId,
            history.dataVersion,
            records
        );
    });
}


// DEMANDER L'ACCÈS SI L'HISTORIQUE EST VERROUILLÉ

export async function ensureHistoryUnlocked(): Promise<void> {

    if (isHistoryUnlocked()) {
        return;
    }

    const status = await getHistoryVaultStatus();

    if (status === "locked") {
        await askHistoryAccess("unlock");
    } else {
        await askHistoryAccess("create");
    }

    checkSession();
}
