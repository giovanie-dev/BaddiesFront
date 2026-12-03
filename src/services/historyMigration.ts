import { readOldHistory } from "./database";
import { validateHistory } from "./historyValidation";
import type { LegacyHistory } from "./historyTypes";

// récuperer l'ancien historique
export async function getLegacyHistory(): Promise<LegacyHistory> {

    const indexedDbData = await readOldHistory();

    const localStorageData = localStorage.getItem("historique");

    const records = validateHistory(indexedDbData);

    if (localStorageData) {

        const oldRecords = validateHistory(
            JSON.parse(localStorageData)
        );

        for (const record of oldRecords) {

            const duplicate = records.find(function(item) {
                return item.id === record.id;
            });

            if (!duplicate) {
                records.push({
                    ...record,
                    ownerId: null
                });
            }
        }
    }

    return {
        indexedDbData,
        localStorageData,
        records
    };
}