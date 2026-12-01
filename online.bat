@echo off
chcp 65001 >nul
title NotaFacil online
cd /d "%~dp0"

set CLOUDFLARED=C:\Program Files (x86)\cloudflared\cloudflared.exe
if not exist "%CLOUDFLARED%" set CLOUDFLARED=C:\Program Files\cloudflared\cloudflared.exe
if not exist "%CLOUDFLARED%" (
  echo O cloudflared nao esta instalado.
  echo Instale com:  winget install --id Cloudflare.cloudflared -e
  pause
  exit /b 1
)

if not exist "data" mkdir data

REM Sobe o servidor se a porta 3210 ainda nao estiver em uso.
netstat -ano | findstr /r /c:":3210 .*LISTENING" >nul
if errorlevel 1 (
  echo Iniciando o NotaFacil...
  start "NotaFacil servidor" /min cmd /c "node server.mjs"
  timeout /t 2 >nul
)

echo.
echo ============================================================
echo  Abrindo o acesso pela internet (Cloudflare Tunnel)
echo.
echo  Copie o endereco https://....trycloudflare.com que
echo  aparecer abaixo e abra no celular.
echo.
echo  Esse endereco muda cada vez que voce abrir este atalho.
echo  Deixe esta janela aberta enquanto quiser acesso online.
echo ============================================================
echo.

"%CLOUDFLARED%" tunnel --url http://localhost:3210 --no-autoupdate

echo.
echo O tunel foi encerrado. O acesso pela internet parou.
pause
