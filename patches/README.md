Nessuna patch in uso: vedi la sezione 9 di [ARCHITECTURE_NOTES.md](../ARCHITECTURE_NOTES.md).

Se ne servisse una (regole nella sezione 1.2 di [PLAN.md](../PLAN.md)):

- un file `NNNN-scopo.patch` per scopo, applicato in ordine di nome;
- in testa, prima del diff, a cosa serve e perché non bastava una soluzione esterna;
- solo file dentro `client/`: il codice Rust non si modifica.

Si crea modificando `vendor/phase`, poi con `git -C vendor/phase diff -- client > patches/NNNN-scopo.patch` e infine riportando `vendor/phase` allo stato originale.
