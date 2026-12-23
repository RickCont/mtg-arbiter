// Servito come /phase/config.js, che la UI di phase.rs carica prima di partire.
// L'iframe si apre su /phase/index.html?open=<indirizzo della partita>.
window.__PHASE_CONFIG__ = {};
{
  const target = new URLSearchParams(location.search).get("open");
  if (target) history.replaceState(null, "", target);
}
