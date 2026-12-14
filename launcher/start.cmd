@echo off
rem Starts the NATO Operational Sketch Tool from this folder (no install needed). Close the window to stop.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
