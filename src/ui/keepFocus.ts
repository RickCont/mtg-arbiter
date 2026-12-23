/** Da usare su onMouseDown: il tocco non toglie il cursore dalla ricerca, così sul telefono la tastiera resta aperta tra una carta e l'altra. */
export const keepFocus = (event: { preventDefault(): void }): void => event.preventDefault();
