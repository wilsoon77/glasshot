# Glasshot

Herramienta local, ligera y minimalista de captura de pantalla y anotacion para Windows, construida con **Tauri v2 (Rust + TypeScript/Canvas)** y una barra flotante estilo **Liquid Glass**.

![Ejemplo de PNG exportado con Glasshot](demo-output/glasshot-verified-export.png)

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
