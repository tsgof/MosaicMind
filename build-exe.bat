@echo off
setlocal
pushd "%~dp0" || exit /b 1

where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo ERROR: Install Node.js with npm and add it to PATH.
    goto :fail
)
where cargo.exe >nul 2>&1
if errorlevel 1 (
    echo ERROR: Install Rust and add Cargo to PATH.
    goto :fail
)

if not exist "node_modules\.bin\tauri.cmd" (
    call npm ci
    if errorlevel 1 goto :fail
)

set "CARGO_TARGET_DIR=%CD%\src-tauri\target"
call npm run tauri -- build --no-bundle
if errorlevel 1 goto :fail

set "EXE=%CARGO_TARGET_DIR%\release\mosaicmind.exe"
if not exist "%EXE%" goto :fail

echo.
echo Release EXE: "%EXE%"
popd
exit /b 0

:fail
echo Build failed. See the error above. 1>&2
popd
exit /b 1
