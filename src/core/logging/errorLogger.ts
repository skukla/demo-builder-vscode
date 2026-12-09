import * as vscode from 'vscode';
import { getLogger, DebugLogger } from './debugLogger';
import { failureSentence } from '@/core/utils/failureSentence';
import { plain } from '@/core/utils/plainText';
import { showPlainError } from '@/core/vscode/plainNotice';

/** A critical error's notification stem: "Demo Builder Error: <sentence>", else "Demo Builder Error." */
const CRITICAL_STEM = plain('Demo Builder Error');

export class ErrorLogger {
    private debugLogger: DebugLogger | undefined;
    private statusBarItem: vscode.StatusBarItem;
    private diagnostics: vscode.DiagnosticCollection;
    private errorCount = 0;
    private warningCount = 0;
    
    constructor(context: vscode.ExtensionContext) {
        // Use the unified DebugLogger instead of creating own channel
        try {
            this.debugLogger = getLogger();
        } catch {
            // DebugLogger not initialized yet - this shouldn't happen in normal use
            console.error('ErrorLogger: DebugLogger not initialized');
        }
        
        // Create status bar item for quick error/warning indicator
        this.statusBarItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Left,
            100,
        );
        this.statusBarItem.command = 'demoBuilder.showLogs';
        context.subscriptions.push(this.statusBarItem);
        
        // Create diagnostic collection for Problems panel
        this.diagnostics = vscode.languages.createDiagnosticCollection('demo-builder');
        context.subscriptions.push(this.diagnostics);
        
        // Note: demoBuilder.showLogs command is registered in extension.ts
    }
    
    /**
     * Log an informational message
     */
    logInfo(message: string, context?: string): void {
        if (!this.debugLogger) return;
        
        const contextStr = context ? ` [${context}]` : '';
        this.debugLogger.info(`${contextStr}${message}`);
    }
    
    /**
     * Log a warning message
     */
    logWarning(message: string, context?: string): void {
        if (!this.debugLogger) return;
        
        const contextStr = context ? ` [${context}]` : '';
        this.debugLogger.warn(`${contextStr}${message}`);
        
        this.warningCount++;
        this.updateStatusBar();
    }
    
    /**
     * Log an error message with optional detailed information
     */
    logError(error: Error | string, context?: string, critical = false, details?: string): void {
        if (!this.debugLogger) return;
        
        const contextStr = context ? ` [${context}]` : '';
        const errorMessage = error instanceof Error ? error.message : error;
        
        // Log to main channel
        this.debugLogger.error(`${contextStr}${errorMessage}`, error instanceof Error ? error : undefined);
        
        // Log details to debug channel if provided
        if (details) {
            this.debugLogger.debug(`Error details for: ${errorMessage}`, { details, critical });
        }
        
        this.errorCount++;
        this.updateStatusBar();
        
        // Show notification for critical errors: a sentence of ours when the error carries one,
        // never the raw text, which the line above already wrote to the log (PL-124).
        if (critical) {
            showPlainError(
                failureSentence(CRITICAL_STEM, error),
                'Show Logs',
            ).then(selection => {
                if (selection === 'Show Logs') {
                    this.show();
                }
            });
        }
    }
    
    /**
     * Clear the log output channel and reset counters
     */
    clear(): void {
        if (this.debugLogger) {
            this.debugLogger.clear();
        }
        this.errorCount = 0;
        this.warningCount = 0;
        this.diagnostics.clear();
        this.updateStatusBar();
    }
    
    /**
     * Show the output channel
     */
    show(): void {
        if (this.debugLogger) {
            this.debugLogger.show(false);
        }
    }
    
    /**
     * Update the status bar with error/warning counts
     */
    private updateStatusBar(): void {
        if (this.errorCount > 0 || this.warningCount > 0) {
            const errorText = this.errorCount > 0 ? `$(error) ${this.errorCount}` : '';
            const warningText = this.warningCount > 0 ? `$(warning) ${this.warningCount}` : '';
            this.statusBarItem.text = `${errorText} ${warningText}`.trim();
            this.statusBarItem.tooltip = 'Click to show Demo Builder logs';
            this.statusBarItem.show();
        } else {
            this.statusBarItem.hide();
        }
    }
    
    /**
     * Add a diagnostic (error/warning) to the Problems panel
     */
    addDiagnostic(
        uri: vscode.Uri,
        message: string,
        severity: vscode.DiagnosticSeverity = vscode.DiagnosticSeverity.Error,
        range?: vscode.Range,
    ): void {
        const diagnostic = new vscode.Diagnostic(
            range || new vscode.Range(0, 0, 0, 0),
            message,
            severity,
        );
        
        const existingDiagnostics = this.diagnostics.get(uri) || [];
        this.diagnostics.set(uri, [...existingDiagnostics, diagnostic]);
    }
    
    /**
     * Dispose of resources
     */
    dispose(): void {
        this.statusBarItem.dispose();
        this.diagnostics.dispose();
    }
}