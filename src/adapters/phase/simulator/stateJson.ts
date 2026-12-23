/**
 * Il motore segna "un oggetto ancora da stabilire" con il massimo intero a 64 bit. JavaScript lo arrotonda per
 * eccesso, e il motore rifiuterebbe tutto lo stato: va rimesso a posto in ogni stato passato da JSON.parse.
 */
export const repairState = (json: string): string => json.replaceAll("18446744073709552000", "18446744073709551615");
