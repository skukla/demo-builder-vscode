import * as path from 'path';
import * as vscode from 'vscode';
import { BaseCommand } from '@/core/base/baseCommand';
import { plain } from '@/core/utils/plainText';
import { Project } from '@/types/base';
import { getComponentInstancesByType } from '@/types/typeGuards';

export class ConfigureCommand extends BaseCommand {
    public async execute(): Promise<void> {
        try {
            const project = await this.stateManager.getCurrentProject();
            if (!project) {
                await this.showWarning(plain('No project found to configure.'));
                return;
            }

            // Find frontend component dynamically by type (not hardcoded ID)
            const frontendComponent = getComponentInstancesByType(project, 'frontend')[0];

            const options = [
                {
                    label: '$(edit) Edit Environment Variables',
                    description: 'Open .env file',
                    value: 'env',
                },
                {
                    label: '$(cloud) Update Mesh Configuration',
                    description: 'Redeploy API Mesh',
                    value: 'mesh',
                },
                {
                    label: '$(server) Change Frontend Port',
                    description: `Current: ${frontendComponent?.port || 3000}`,
                    value: 'port',
                },
                {
                    label: '$(gear) Advanced Configuration',
                    description: 'Edit project configuration file',
                    value: 'advanced',
                },
            ];

            const selection = await this.showQuickPick(options, {
                placeHolder: 'What would you like to configure?',
            });

            if (!selection) {
                return;
            }

            switch (selection.value) {
                case 'env':
                    await this.editEnvironmentFile(project);
                    break;
                case 'mesh':
                    await this.updateMesh(project);
                    break;
                case 'port':
                    await this.changePort(project);
                    break;
                case 'advanced':
                    await this.openAdvancedConfig(project);
                    break;
            }
            
        } catch (error) {
            await this.showError(plain('Configuration failed'), error as Error);
        }
    }

    private async editEnvironmentFile(project: Project): Promise<void> {
        const envPath = path.join(project.path, '.env');
        const document = await vscode.workspace.openTextDocument(envPath);
        await vscode.window.showTextDocument(document);
    }

    private async updateMesh(_project: Project): Promise<void> {
        const confirm = await this.confirm(
            'Redeploy API Mesh?',
            'This will update the mesh configuration and redeploy it to Adobe.',
        );

        if (confirm) {
            // Implementation for mesh update
            await this.showInfo('Mesh update functionality coming soon');
        }
    }

    private async changePort(project: Project): Promise<void> {
        // Find frontend component dynamically by type (not hardcoded ID)
        const frontendComponent = getComponentInstancesByType(project, 'frontend')[0];
        if (!frontendComponent) {
            await this.showWarning(plain('Frontend component not found in project'));
            return;
        }

        const newPort = await this.showInputBox({
            prompt: 'Enter new port number',
            value: String(frontendComponent.port || 3000),
            validateInput: (value) => {
                const port = parseInt(value);
                if (isNaN(port)) return 'Port must be a number';
                if (port < 1024 || port > 65535) return 'Port must be between 1024 and 65535';
                return undefined;
            },
        });

        if (newPort) {
            frontendComponent.port = parseInt(newPort);
            await this.stateManager.saveProject(project);
            await this.showInfo(`Port changed to ${newPort}`);

            if (frontendComponent.status === 'running') {
                const selection = await vscode.window.showInformationMessage(
                    'Restart the demo to apply the port change',
                    'Restart Now',
                );
                if (selection === 'Restart Now') {
                    try {
                        // The one restart, for the project whose port changed (PL-104 fix 12).
                        await vscode.commands.executeCommand('demoBuilder.restartDemo', project.path);
                    } catch (error) {
                        // The reason goes to the log with the sentence (showError).
                        const reason = error instanceof Error ? error : new Error(String(error));
                        await this.showError(plain('Failed to restart demo.'), reason);
                    }
                }
            }
        }
    }

    private async openAdvancedConfig(project: Project): Promise<void> {
        const configPath = path.join(project.path, 'config.yaml');
        try {
            const document = await vscode.workspace.openTextDocument(configPath);
            await vscode.window.showTextDocument(document);
        } catch {
            await this.showWarning(plain('Configuration file not found'));
        }
    }
}