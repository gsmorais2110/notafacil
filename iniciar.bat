@echo off
chcp 65001 >nul
title NotaFacil
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js nao encontrado.
  echo  Instale a versao 24 ou superior em https://nodejs.org e tente de novo.
  echo.
  pause
  exit /b 1
)

echo.
echo  Iniciando o NotaFacil...
echo  Para encerrar, feche esta janela ou pressione Ctrl+C.
echo.

node server.mjs --open
if errorlevel 1 pause
