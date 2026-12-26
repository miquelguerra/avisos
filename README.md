# Avisos
PWA personal de recordatoris en català. HTML/JS sense compilació, Supabase (dades, fotos, push) i GitHub Pages.
- `parser.js`: entén les frases amb regles, sense IA.
- `app.js`: pantalles i dades. `sw.js`: notificacions.
- Al servidor: funció `avisos`, cridada per pg_cron cada 5 minuts. Només s'admet un compte.
