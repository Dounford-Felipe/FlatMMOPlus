class FlatMMOPlusPlugin {
	config: {
		ignorePings: boolean
		pingVolume: number
		showTime: boolean
		showSpam: boolean
		hideUnwanted: boolean
		fontSize: number
		chatOpacity: number
		maxMessages: number
		pingChat: boolean
		alwaysTabsPM: boolean
		defaultPmChat: "whisper" | "local" | "global"
		lvlChat: number
		fetchLevels: any //TBD Liam check this later
		ignoredLvlPlayers: string[]
		shortcuts: Record<string, string>
		nicknames: Record<string, string>
		ignoredPlayers: string[]
		ignoredWords: string[]
		watchedPlayers: string[]
		watchedWords: string[]
	}
	changedConfigs: string[]
}

declare const Globals = {
	local_username: "username"
}