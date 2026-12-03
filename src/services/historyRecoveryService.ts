
import { readHistory } from "./database";
import { encryptData, decryptData } from "./cryptoService";
import { validateHistory } from "./historyValidation";

import {exclusive,getGeneration, getCurrentOwner, checkOperation, checkSession, lockHistory, HistoryLockedError,
     getProtectedKeys, generateSecret,generateRecoveryCode,normalizeRecoveryCode,validateSecret,prepareActivation,
    commitHistory,startHistorySession} from "./historyVaultService";

import type {EncryptedHistory,PreparedHistoryRecovery} from "./historyTypes";


// CRÉER OU RENOUVELER LE CODE DE RÉCUPÉRATION
export function prepareHistoryRecovery(): Promise<PreparedHistoryRecovery> {

    const expectedGeneration = getGeneration();
    const ownerId = getCurrentOwner();

    return exclusive(async function() {

        checkOperation(expectedGeneration, ownerId);

        const access = checkSession();
        const history = await readHistory();

        if (!history ||
            history.dataVersion !== access.dataVersion) {

            lockHistory();
            throw new HistoryLockedError();
        }

        const existingKeys = getProtectedKeys(history);

        const records = structuredClone(access.records);

        let secret = access.secret;

        if (!existingKeys) {
            secret = generateSecret();
        }

        const code = generateRecoveryCode();

        const passwordAccess = existingKeys
            ? existingKeys.password
            : await encryptData(secret, access.secret);

        const recoveryAccess = await encryptData(
            secret,
            normalizeRecoveryCode(code)
        );

        const encryptedHistory = existingKeys
            ? history.encryptedHistory
            : await encryptData(records, secret);

        validateHistory(
            await decryptData(encryptedHistory, secret)
        );

        checkOperation(expectedGeneration, ownerId);

        const newHistory: EncryptedHistory = {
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
            records,
            newHistory,
            history.dataVersion,
            undefined,
            expectedGeneration,
            ownerId
        );
    });
}


// RÉCUPÉRER L'HISTORIQUE AVEC LE CODE

export function recoverHistoryVault(
    code: string,
    newPassword: string
): Promise<void> {

    const expectedGeneration = getGeneration();
    const ownerId = getCurrentOwner();

    return exclusive(async function() {

        checkOperation(expectedGeneration, ownerId);

        if (newPassword.length < 12) {
            throw new Error(
                "Le nouveau mot de passe doit contenir au moins 12 caractères."
            );
        }

        const history = await readHistory();

        if (!history) {
            throw new Error(
                "Aucun historique disponible sur cet appareil."
            );
        }

        const keys = getProtectedKeys(history);

        if (!keys) {
            throw new Error(
                "Aucun code de récupération n'a été activé."
            );
        }

        let secret: string;

        try {

            secret = validateSecret(
                await decryptData(
                    keys.recovery,
                    normalizeRecoveryCode(code)
                )
            );

        } catch {
            throw new Error(
                "Code de récupération incorrect ou protection endommagée."
            );
        }

        const records = validateHistory(
            await decryptData(
                history.encryptedHistory,
                secret
            )
        );

        const passwordAccess = await encryptData(
            secret,
            newPassword
        );

        const newHistory: EncryptedHistory = {
            ...history,
            dataVersion: crypto.randomUUID(),
            protectedKey: {
                password: passwordAccess,
                recovery: keys.recovery
            }
        };

        checkOperation(expectedGeneration, ownerId);

        await commitHistory(
            newHistory,
            history.dataVersion
        );

        checkOperation(expectedGeneration, ownerId);

        startHistorySession(
            secret,
            ownerId,
            newHistory.dataVersion,
            records
        );
    });
}
