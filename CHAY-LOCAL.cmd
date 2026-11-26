@echo off
setlocal
title Smart Meal-Prep - Local
cd /d "%~dp0"
node scripts/start-local.mjs %*
if errorlevel 1 pause
