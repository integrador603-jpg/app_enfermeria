# Inducción Enfermería – Maternidad Provincial

App web del programa de inducción para enfermería de reciente ingreso. Tiene cinco áreas, una biblioteca de protocolos, una carpeta de novedades, un chat de consultas con Gemini, cuestionarios cada 10 días y un panel de seguimiento para coordinación.

- Las agentes entran con su **legajo y una contraseña**. No necesitan cuentas de Google, Claude ni ningún otro servicio.
- No usa dependencias externas: solo Node.js 22.13 o superior. Los datos se guardan en una base SQLite dentro de un volumen de Railway.

## 1. Subir el código a GitHub

1. Entrá a github.com y creá una cuenta si no tenés.
2. Arriba a la derecha tocá **+ → New repository**.
3. Nombre: `induccion-enfermeria`. Elegí **Private**. Tocá **Create repository**.
4. En la página del repositorio vacío, tocá **uploading an existing file**.
5. Descomprimí el archivo `induccion-enfermeria.zip` en tu computadora. Abrí la carpeta y arrastrá **todo su contenido** (las carpetas `public` y `seed` y los archivos sueltos) a la página de GitHub.
6. Abajo tocá **Commit changes**.

## 2. Publicar en Railway

1. Entrá a railway.com y tocá **Login → Login with GitHub**.
2. Tocá **New Project → Deploy from GitHub repo** y elegí `induccion-enfermeria`. Si no aparece, tocá **Configure GitHub App** y dale acceso a ese repositorio.
3. **Agregá un volumen.** Sin volumen, todos los datos se borran cada vez que la app se reinicia.
   - En el lienzo del proyecto, hacé clic derecho sobre el servicio y elegí **Attach volume**. También podés tocar **+ Create → Volume** y conectarlo al servicio.
   - En **Mount path** escribí `/data`.
4. **Cargá las variables.** Abrí el servicio, andá a la pestaña **Variables** y agregá estas:

   | Variable | Valor |
   | --- | --- |
   | `DATA_DIR` | `/data` |
   | `COORD_CODE` | Un código secreto, solo para coordinación. Por ejemplo, `Coord-Maternidad-7391`. |
   | `GEMINI_API_KEY` | Tu clave de Gemini (ver el paso 3 de esta guía) |

5. **Generá el enlace público.** En la pestaña **Settings → Networking**, tocá **Generate Domain**. Te da una dirección que termina en `.up.railway.app`. Ese es el enlace de la app.
6. Esperá a que el despliegue figure como **Active** (en verde) y abrí el enlace.

## 3. Conseguir la clave gratuita de Gemini (para el chat)

1. Entrá a aistudio.google.com con tu cuenta de Google.
2. Tocá **Get API key → Create API key**.
3. Copiá la clave y pegala en Railway, en la variable `GEMINI_API_KEY`.

Sin esta clave, la app funciona igual. El chat solo responde que todavía no está configurado, y las consultas quedan registradas para coordinación.

Importante: en el plan gratuito de Gemini, Google puede usar las consultas para mejorar sus productos. En el chat **no se escriben nombres ni datos de pacientes**, y así lo avisa la pantalla de Consultas.

## 4. Primer ingreso

1. Abrí el enlace y tocá **Registrarme**.
2. Completá tus datos. Abrí **Soy coordinación** y escribí el código que pusiste en `COORD_CODE`.
3. En **Panel → Institución y código**, cargá el nombre, la misión y la visión oficiales.
4. En **Protocolos**, subí los protocolos. Completá siempre los **puntos clave**: son lo que usa el chat para responder.
5. En **Panel → Banco de preguntas**, reemplazá las preguntas de ejemplo por preguntas sobre los protocolos de la maternidad.
6. Tocá **Panel → Compartir app** y mandá el mensaje por WhatsApp a las ingresantes.

## Uso diario de coordinación

- **Dar de baja:** Panel → Agentes → Gestionar → **Dar de baja**. La persona ya no puede ingresar y deja de contar en las métricas, pero su historial se conserva. Se ve con el filtro **Mostrar dados de baja** y se puede reactivar.
- **Contraseña olvidada:** Gestionar → **Blanquear contraseña**. La app genera una clave temporal de 6 números. Al ingresar con ella, la agente tiene que elegir una nueva.
- **Sumar otra coordinadora:** Gestionar → **Hacer coordinación**.
- **Exportar:** Panel → **Descargar CSV** (se abre en Excel).
- **Copia de seguridad:** en Railway, abrí el volumen y andá a **Backups** para programar copias automáticas.

## Costos

Railway cobra el uso real. Para una app chica como esta conviene el plan **Hobby**, de USD 5 por mes con USD 5 de uso incluidos, que mantiene la app siempre encendida. El plan gratuito pone la app a dormir cuando nadie la usa y tiene un crédito mensual muy chico. Los precios vigentes están en railway.com/pricing. Gemini es gratis dentro de los límites del plan gratuito.

## Para quien programe

```bash
npm start        # sin instalar nada; requiere Node 22.13+
# variables opcionales: PORT, DATA_DIR, COORD_CODE, GEMINI_API_KEY, GEMINI_MODEL (por defecto gemini-flash-latest)
```

- `server.js`: servidor HTTP, base SQLite (`node:sqlite`), sesiones con cookie HttpOnly, contraseñas con scrypt y API REST.
- `public/`: interfaz (HTML, CSS y JavaScript sin frameworks). Se puede instalar en el celular como app.
- `seed/preguntas.json`: las 60 preguntas iniciales. Se cargan solo la primera vez.
- Las rondas se habilitan los días 0, 10 y 20 desde la fecha de ingreso, en horario de Argentina. Las correcciones se hacen en el servidor, y las respuestas correctas no se envían hasta que la agente rinde el cuestionario.
