# 🎨 ESTUDIO DIGITAL FINISHER IA — RETO VIRTUAL VENEZUELA 10K
## 📋 Documento Maestro de Traspaso Técnico y Arquitectura (Handover Spec)

> [!IMPORTANT]
> **Propósito de este documento:**  
> Servir como memoria técnica central para abrir una **nueva conversación dedicada exclusivamente a `estudio.html`** sin perder el hilo de las decisiones, lecciones aprendidas, código implementado y próximos pasos.
>
> 🔗 **Conversación de Origen:** [Conversación Principal Reto Virtual Vzla](conversation://d17fbd31-cc92-4f81-8a1d-74c7f8fa6010)

---

## 🏛️ 1. Visión General del Proyecto
El **Estudio Digital Finisher** (`https://www.retovirtualvzla.com/estudio.html`) es la herramienta oficial de la carrera para que cada corredor que complete sus 10K transforme sus fotos y tiempos en:
1. **Una Foto Finisher Cinematográfica 9:16** (formato vertical para Instagram Stories, TikTok y WhatsApp).
2. **Un Reel de Video Animado de 6 segundos** con zoom suave (Ken Burns), barrido de luz, partículas y **banda sonora electrónica sintetizada a 124 BPM** (generado 100% en el navegador con Web Audio API y Canvas, a $0 costo de servidor).
3. **HUD Oficial de Logros:** Estampado automático con datos reales del corredor (`#DORSAL`, `NOMBRE`, `10.00 KM`, `TIEMPO OFICIAL`, `RITMO PROM.` y `CIUDAD`).

---

## 📂 2. Archivos Clave del Ecosistema

| Archivo | Ubicación | Rol Técnico |
| :--- | :--- | :--- |
| **`estudio.html`** | Raíz del proyecto | Interfaz de usuario, catálogo de estilos, compresión de fotos a 1024px @ 0.88, HUD 9:16 y grabador de Reel animado. |
| **`api/generar-estudio.js`** | `/api/generar-estudio.js` | Endpoint Serverless Vercel conectado a Cloudflare Workers AI (`@cf/black-forest-labs/flux-2-klein-9b`). |
| **`img/medalla_real_10k.jpg`** | `/img/` | Referencia física oficial 3D (escultura dorada con Puente sobre el Lago, Médanos, Salto Ángel y ola 2026). |
| **`img/RV_logo_oficial.webp`** | `/img/` | Isotipo / Logo oficial de Reto Virtual Venezuela. |
| **`img/grow-logo.png`** | `/img/` | Firma tecnológica Grow Studio. |

---

## 🧠 3. Lecciones Críticas Aprendidas y Ajustes Realizados

### ❌ A. El Error de "Embutir la Medalla en Todos los Estilos" (Detectado y Corregido)
* **El problema:** En las primeras pruebas, el servidor inyectaba la Medalla 3D en **todas las 5 variaciones de poses**, obligando a la IA a meter la medalla incluso en estilos donde no tenía sentido (ej: reflejo en lentes de asfalto, árbol de logros o paisajes de montaña).
* **La Solución Arquitectónica:** **Ingredientes Modulares por Estilo**.
  * Si el estilo es *"Medalla Monumental"* o *"Podio 3D"* ➡️ **Sí entra la Medalla 3D Oficial**.
  * Si el estilo es *"Asfalto y Lentes"* ➡️ **NO entra medalla**; entra carretera, tenis y reflejos.
  * Si el estilo es *"Doble Exposición"* ➡️ **NO entra medalla**; entran montañas, bruma y silueta.
  * Si el estilo pide marca ➡️ entra el Logo Oficial RV.

### ❌ B. Deformidades Biológicas y Rostros de la IA
* Los modelos generativos de difusión (Flux, Stable Diffusion, Midjourney, Imagen) tienden a:
  * Alterar las facciones originales del atleta (lo "europeizan" o lo ponen como muñeco 3D).
  * Deformar extremidades (rodillas torcidas, dedos extra).
  * Generar textos distorsionados (ej: escribió *"RETO VIRITUAL"* con una "I" inventada).
* **Solución de Doble Vía (La propuesta ganadora):**
  1. **Vía Automática en la Web:** Botón `⚡ CREAR MI IMAGEN CON ESTE ESTILO` para quienes quieran la generación directa en Cloudflare.
  2. **Vía "Prompt Maestro" (Para usar en Gemini / Google Flow / ChatGPT):**  
     Botón **`📋 COPIAR PROMPT IA`** que arma el prompt perfecto con los datos del corredor y los links directos a los ingredientes oficiales (`https://www.retovirtualvzla.com/img/medalla_real_10k.jpg`). El atleta lo pega en Gemini o Flow, obtiene su imagen perfecta, y luego entra a `estudio.html` solo para **estampar su HUD oficial y descargar su Reel con música**.

### ⚠️ C. Cuotas de Cloudflare Workers AI
* **Plan Gratuito:** 10.000 neuronas diarias.
* **Consumo de FLUX.2 Klein 9B:** ~1.100 neuronas por imagen en 576x1024 9:16 (~8 a 9 imágenes gratis por día).
* **Horario de Reinicio:** 00:00 UTC (**8:00 PM hora Venezuela**).
* **Plan Paid ($5/mes):** 10.000 neuronas/día gratis incluidas; al pasarse, no se bloquea sino que cobra $0.011 por cada 1.000 neuronas adicionales (~$0.015 por imagen extra).

---

## 🛠️ 4. Tareas Pendientes para la Nueva Conversación

1. **Modulación Estricta de Ingredientes en `api/generar-estudio.js`:**
   - Desacoplar `VARIACIONES_DINAMICAS` para que solo mencionen la medalla si el `estiloId` es de medalla.
   - Definir qué estilos cargan `medalla_real_10k.jpg`, cuáles cargan `RV_logo_oficial.webp` y cuáles son puramente de asfalto/paisaje.
2. **Potenciar el Botón `📋 COPIAR PROMPT IA` en `estudio.html`:**
   - Generar prompts limpios adaptados para **Google Gemini** y **Google Flow (Veo)** con los links públicos de los ingredientes correspondientes.
   - Agregar botón directo *"Abrir Gemini"* o *"Abrir Google Flow"*.
3. **Flujo "Subir mi imagen de IA para estampar":**
   - Asegurar que si el atleta generó su imagen afuera (en Gemini), pueda arrastrarla a `estudio.html` para aplicarle el HUD `#025 CARLOS GOITIA · 10K` y exportar su Reel 9:16 animado con música en 2 segundos.
4. **Firma Obligatoria Protocolo KDOG_K:** En toda respuesta de modificación visual/CSS en el proyecto.
