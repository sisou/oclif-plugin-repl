import {Command} from '@oclif/core'
import fs from 'node:fs'
import path from 'node:path'
import repl from 'node:repl'

type REPLServer = ReturnType<typeof repl.start>

export default class Repl extends Command {
  static description = 'Open an interactive REPL session to run commands'
  static examples = ['$ repl']
  static postRun: ((repl: {
    server: REPLServer;
    setPrompt(prompt: string): void;
  }) => unknown) | undefined

  private readonly commands: Array<{description?: string; id: string}> = []

  async run(): Promise<void> {
    // string-argv is ESM-only, so it has to be imported dynamically from this CommonJS module
    const {default: string2Argv} = await import('string-argv')
    this.log('Entering REPL: type `Ctrl+C` or `.exit` to exit')
    await new Promise(() => {
      let isInUse = false
      let isClosed = false
      const server = repl.start({
        completer: (line: string) => {
          if (this.commands.length === 0) {
            this.commands.push({id: '.exit'})
            for (const command of this.config.commands) {
              if (command.hidden) continue
              this.commands.push({
                description: command.description ?? '',
                id: command.id,
              })
            }
          }

          const result: [string[], string] = [
            this.commands
            .filter(command => command.id.startsWith(line))
            .map(command => command.id),
            line,
          ]
          return result
        },
        eval: (input: string) => {
          const [id, ...argv] = string2Argv(input)
          if (!id || isInUse) {
            server.displayPrompt()
            return
          }

          isInUse = true
          const execute = async () => {
            if (id === this.id) {
              this.log('I heard you liked REPLs, so I put a REPL in a REPL.')
              return
            }

            await this.config.runCommand(id, argv)
          }

          execute()
          .catch((error: unknown) => {
            const {code, message} = error as {code?: string; message: string}
            if (code !== 'EEXIT') this.log(message)
          })
          .finally(() => {
            isInUse = false
            if (!isClosed) server.displayPrompt()
          })
        },
      })

      if (Repl.postRun) Repl.postRun({
        server,
        setPrompt(prompt: string): void {
          server.setPrompt(prompt)
          server.displayPrompt(true)
        },
      })

      fs.mkdirSync(this.config.cacheDir, {recursive: true})
      const historyFile = path.join(this.config.cacheDir, '.repl_history')
      server.setupHistory(historyFile, error => {
        if (error) this.debug(`Failed to setup REPL history: ${error.message}`)
        else this.debug(`Initialized REPL history at ${historyFile}`)
      })

      server.on('exit', () => {
        isClosed = true
        void this.config.runHook('postrun', {
          argv: this.argv,
          Command: Repl,
        })
      })
    })
    process.exit() // eslint-disable-line unicorn/no-process-exit
  }
}
