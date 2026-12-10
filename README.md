# Glasshot

Herramienta local, ligera y minimalista de captura de pantalla y anotacion para Windows, construida con **Tauri v2 (Rust + TypeScript/Canvas)** y una barra flotante estilo **Liquid Glass**.

## Descarga directa (Windows x64)

- **Instalador Windows (`.exe`, 1.33 MB):** [Glasshot_0.1.0_x64-setup.exe](releases/Glasshot_0.1.0_x64-setup.exe)

## Demo visual

### 1. Editor en vivo con barra flotante Liquid Glass
Seleccion de area con dimensiones en vivo (`W × H px`), herramientas flotantes estilo Liquid Glass, difuminado gaussiano, pixelado, flechas, numerales secuenciales `1, 2, 3`, resaltador, rectangulo y texto:

![Editor de Glasshot con barra flotante Liquid Glass](demo-output/editor-liquid-glass.png)

### 2. Comparativa: captura original vs. PNG exportado

| Antes (captura original con datos privados) | Despues (PNG exportado con blur, pixelado y anotaciones) |
| :---: | :---: |
| ![Captura original](demo-output/sample-input.png) | ![PNG exportado por Glasshot](demo-output/glasshot-verified-export.png) |

## Caracteristicas principales

- **Consumo minimo en reposo (~5-10 MB de RAM):** al minimizar a la bandeja del sistema o finalizar una captura, se libera por completo WebView2 y solo permanece activo el proceso nativo en Rust.
- **Soporte multi-monitor:** captura todos los monitores conectados en un unico lienzo virtual para recortar en cualquier pantalla.
- **Atajo global:** `Alt+Shift+S` (con respaldo automatico `Ctrl+Alt+S`) e icono en la bandeja del sistema.
- **Barra flotante estilo Liquid Glass** dentro del editor y pantalla de bienvenida solida de alto contraste.
- **Herramientas de anotacion:**
  - `V` Mover / seleccionar elementos ya dibujados (`Supr` / `Backspace` para borrar, doble clic en texto para editar)
  - `1` Ajustar area de recorte
  - `2` Flecha vectorial
  - `3` Numerales secuenciales (`1, 2, 3...`, arrastra para anadir cola indicadora)
  - `4` Difuminado gaussiano real para datos privados
  - `5` Pixelado (mosaico) para datos privados
  - `6` Rectangulo
  - `7` Resaltador translucido
  - `8` Lapiz libre suavizado
  - `9` Texto con halo de contraste
- **Salida 100% local:** Deshacer/Rehacer (`Ctrl+Z` / `Ctrl+Y`), Copiar al portapapeles (`Ctrl+C`), Guardar PNG (`Ctrl+S`) y Guardado rapido en `Imagenes/Glasshot/`.

## Requisitos para compilar desde el codigo fuente (Windows)

- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://rustup.rs/) (`stable`)
- [Visual Studio 2022 C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (carga de trabajo *Desarrollo para el escritorio con C++*)
- Microsoft Edge WebView2 (preinstalado en Windows 10/11)

## Desarrollo y compilacion

```powershell
# Instalar dependencias frontend
npm install

# Ejecutar en modo desarrollo
npm run tauri dev

# Compilar ejecutable e instaladores (.exe NSIS y .msi)
npm run tauri build
```

Los instaladores generados se guardan en `src-tauri/target/release/bundle/`.

Para liberar el espacio temporal de compilacion de Rust despues de generar el instalador:

```powershell
cd src-tauri
cargo clean
```
