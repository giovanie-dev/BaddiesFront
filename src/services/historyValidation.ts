
import type { HistoryEvaluation } from "./historyTypes";

function isNullableString(value: unknown): boolean {
    return value === null || typeof value === "string";
}

function isStringArray(value: unknown): boolean {

    if (!Array.isArray(value)) {
        return false;
    }

    for (const item of value) {
        if (typeof item !== "string") {
            return false;
        }
    }

    return true;
}

function isValidEvaluation(evaluation: unknown): boolean {

    if (typeof evaluation !== "object" || evaluation === null) {
        return false;
    }

    if (!("intensiteNiveau" in evaluation) ||
        !isNullableString(evaluation.intensiteNiveau)) {
        return false;
    }

    if (!("intensiteValeur" in evaluation)) {
        return false;
    }

    if (evaluation.intensiteValeur !== null) {

        if (typeof evaluation.intensiteValeur !== "number" ||
            !Number.isFinite(evaluation.intensiteValeur)) {
            return false;
        }
    }

    if (!("contextes" in evaluation) ||
        !isNullableString(evaluation.contextes)) {
        return false;
    }

    if (!("option" in evaluation) ||
        !isNullableString(evaluation.option)) {
        return false;
    }

    if (!("localisations" in evaluation) ||
        !isStringArray(evaluation.localisations)) {
        return false;
    }

    if (!("symptomes" in evaluation) ||
        !isStringArray(evaluation.symptomes)) {
        return false;
    }

    return true;
}


export function isValidHistoryEvaluation(
    historyEvaluation: unknown
): historyEvaluation is HistoryEvaluation {

    // Vérifier que c'est un objet
    if (typeof historyEvaluation !== "object" ||
        historyEvaluation === null) {
        return false;
    }

    // Vérifier l'identifiant
    if (!("id" in historyEvaluation) ||
        typeof historyEvaluation.id !== "string" ||
        historyEvaluation.id.trim() === "") {
        return false;
    }

    // Vérifier la date
    if (!("date" in historyEvaluation) ||
        typeof historyEvaluation.date !== "string" ||
        isNaN(Date.parse(historyEvaluation.date))) {
        return false;
    }

    // Vérifier le tableau des solutions
    if (!("solutions" in historyEvaluation) ||
        !Array.isArray(historyEvaluation.solutions)) {
        return false;
    }

    // Vérifier chaque solution
    for (const solution of historyEvaluation.solutions) {

        if (typeof solution !== "object" || solution === null) {
            return false;
        }

        if (typeof solution.id !== "string" ||
            typeof solution.label !== "string" ||
            typeof solution.description !== "string") {
            return false;
        }
    }

    // Vérifier le propriétaire s'il existe
    if ("ownerId" in historyEvaluation) {

        if (historyEvaluation.ownerId !== undefined &&
            historyEvaluation.ownerId !== null &&
            typeof historyEvaluation.ownerId !== "string") {
            return false;
        }
    }
    if ("evaluation" in historyEvaluation &&
    historyEvaluation.evaluation !== undefined) {

    if (!isValidEvaluation(historyEvaluation.evaluation)) {
        return false;
    }
}

    return true;
}


function cleanHistoryEvaluation(
    historyEvaluation: HistoryEvaluation
): HistoryEvaluation {

    return {
        id: historyEvaluation.id,
        date: historyEvaluation.date,
        evaluation: structuredClone(historyEvaluation.evaluation),
        solutions: structuredClone(historyEvaluation.solutions),
        ownerId: historyEvaluation.ownerId ?? null
    };
}

export function validateHistory(history: unknown): HistoryEvaluation[] {

    if (!Array.isArray(history)) {
        throw new Error("L'historique est invalide.");
    }

    const validHistory: HistoryEvaluation[] = [];

    for (const historyEvaluation of history) {

        if (!isValidHistoryEvaluation(historyEvaluation)) {
            throw new Error("Une évaluation est invalide.");
        }

        const duplicate = validHistory.find(function(item) {
            return item.id === historyEvaluation.id;
        });

        if (duplicate) {
            throw new Error("Une évaluation est en double.");
        }

        validHistory.push(cleanHistoryEvaluation(historyEvaluation));
    }

    return validHistory;
}

