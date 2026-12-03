
import type { Evaluation } from "../evaluation/EvalContext";

import type {
    HistoryEvaluation,
    EncryptedHistory
} from "./historyTypes";

import { readHistory } from "./database";
import { encryptData } from "./cryptoService";
import { validateHistory } from "./historyValidation";

import {exclusive,getGeneration,getCurrentOwner,getHistoryVaultStatus,checkSession,checkOperation,lockHistory,
    HistoryLockedError,ensureHistoryUnlocked,commitHistory,startHistorySession
} from "./historyVaultService";


// RÉCUPÉRER LES ÉVALUATIONS

export function getEvaluations(): Promise<HistoryEvaluation[]> {

    return exclusive(async function() {

        const status = await getHistoryVaultStatus();

        if (status === "empty") {
            return [];
        }

        if (status !== "unlocked") {
            throw new HistoryLockedError();
        }

        const access = checkSession();
        const expectedGeneration = getGeneration();

        const history = await readHistory();

        if (!history ||
            history.dataVersion !== access.dataVersion) {

            lockHistory();
            throw new HistoryLockedError();
        }

        checkOperation(expectedGeneration, access.ownerId);

        const records = access.records.filter(function(item) {

            return item.ownerId == null ||
                   item.ownerId === access.ownerId;
        });

        return structuredClone(records);
    });
}


// MODIFIER L'HISTORIQUE

async function modifyHistory(
    update: (
        records: HistoryEvaluation[],
        ownerId: string | null
    ) => HistoryEvaluation[]
): Promise<void> {

    const access = checkSession();
    const expectedGeneration = getGeneration();

    const history = await readHistory();

    if (!history ||
        history.dataVersion !== access.dataVersion) {

        lockHistory();
        throw new HistoryLockedError();
    }

    const updatedRecords = update(
        structuredClone(access.records),
        access.ownerId
    );

    const records = validateHistory(updatedRecords);

    const encryptedHistory = await encryptData(
        records,
        access.secret
    );

    checkOperation(expectedGeneration, access.ownerId);

    const newHistory: EncryptedHistory = {
        ...history,
        dataVersion: crypto.randomUUID(),
        encryptedHistory
    };

    await commitHistory(
        newHistory,
        history.dataVersion
    );

    checkOperation(expectedGeneration, access.ownerId);

    startHistorySession(
        access.secret,
        access.ownerId,
        newHistory.dataVersion,
        records
    );
}


// AJOUTER OU MODIFIER UNE ÉVALUATION

export async function putEvaluation(
    item: HistoryEvaluation
): Promise<void> {

    const [safeEvaluation] = validateHistory([item]);

    if (!safeEvaluation) {
        throw new Error("Évaluation invalide.");
    }

    const ownerId = getCurrentOwner();

    if (safeEvaluation.ownerId != null &&
        safeEvaluation.ownerId !== ownerId) {

        throw new Error(
            "Cette évaluation appartient à un autre compte."
        );
    }

    await ensureHistoryUnlocked();

    return exclusive(async function() {

        if (ownerId !== getCurrentOwner()) {
            throw new HistoryLockedError();
        }

        await modifyHistory(function(records) {

            const index = records.findIndex(function(record) {
                return record.id === safeEvaluation.id;
            });

            const existingRecord = records[index];

            if (existingRecord &&
                existingRecord.ownerId != null &&
                existingRecord.ownerId !== ownerId) {

                throw new Error("Évaluation inaccessible.");
            }

            if (index >= 0) {
                records[index] = safeEvaluation;
            } else {
                records.push(safeEvaluation);
            }

            return records;
        });
    });
}


// ENREGISTRER UNE NOUVELLE ÉVALUATION

export async function saveEvaluation(
    evaluation: Evaluation,
    solutions: HistoryEvaluation["solutions"]
): Promise<HistoryEvaluation> {

    const item: HistoryEvaluation = {
        id: crypto.randomUUID(),
        date: new Date().toISOString(),
        evaluation: structuredClone(evaluation),
        solutions: structuredClone(solutions),
        ownerId: getCurrentOwner()
    };

    await putEvaluation(item);

    return item;
}


// SUPPRIMER UNE ÉVALUATION

export async function deleteEvaluation(
    id: string
): Promise<void> {

    const ownerId = getCurrentOwner();

    await ensureHistoryUnlocked();

    return exclusive(async function() {

        if (ownerId !== getCurrentOwner()) {
            throw new HistoryLockedError();
        }

        await modifyHistory(function(records) {

            return records.filter(function(item) {

                if (item.id !== id) {
                    return true;
                }

                if (item.ownerId != null &&
                    item.ownerId !== ownerId) {

                    return true;
                }

                return false;
            });
        });
    });
}


// SUPPRIMER LES ÉVALUATIONS D'UN COMPTE

export async function deleteAccountEvaluations(): Promise<void> {

    const ownerId = getCurrentOwner();

    if (!ownerId) {
        return;
    }

    const status = await getHistoryVaultStatus();

    if (status === "empty") {
        return;
    }

    await ensureHistoryUnlocked();

    return exclusive(async function() {

        if (ownerId !== getCurrentOwner()) {
            throw new HistoryLockedError();
        }

        await modifyHistory(function(records) {

            return records.filter(function(item) {
                return item.ownerId !== ownerId;
            });
        });
    });
}


// RÉCUPÉRER UNE ÉVALUATION PAR SON ID

export async function getEvaluationById(
    id: string
): Promise<HistoryEvaluation | null> {

    const records = await getEvaluations();

    const evaluation = records.find(function(item) {
        return item.id === id;
    });

    return evaluation ?? null;
}
