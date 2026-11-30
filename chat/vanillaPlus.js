// ==UserScript==
// @name         FlatMMO+ Vanilla Chat+
// @namespace    com.dounford.flatmmo.chatplus
// @version      1.0.0
// @description  Vanilla chat with tabs
// @author       Liam
// @license      MIT
// @match        *://flatmmo.com/play.php*
// @grant        none
// @require      https://update.greasyfork.org/scripts/544062/FlatMMOPlus.js
// ==/UserScript==

(function () {
	'use strict';

	/**
 * @typedef {Object} ChatData
 * @property {string} username
 * @property {string} tag
 * @property {string} sigil
 * @property {string} color
 * @property {string} message
 * @property {boolean} yell
 * @property {null | "sent" | "received"} pm
 */

	/**
	 * @typedef {Object} Channel
	 * @property {string} name
	 * @property {boolean} isPrivate
	 * @property {boolean} autoScroll
	 * @property {number} unreadMessages
	 * @property {string} inputText
	 * @property {string} lastMessage
	 * @property {string} lastSender
	 * @property {HTMLDivElement} div
	*/


	const ding = new Audio("https://github.com/Dounford-Felipe/DHM-Idle-Again/raw/refs/heads/main/ding.wav");

	class VanillaChatPlus extends FlatMMOPlusPlugin {
		constructor() {
			super("VanillaChatPlus", {
				about: {
					name: GM_info.script.name,
					version: GM_info.script.version,
					author: GM_info.script.author,
					description: GM_info.script.description
				},
				config: [
					{
						id: "ignorePings",
						label: "Silence Pings",
						type: "boolean",
						default: false
					},
					{
						id: "pingVolume",
						label: "Ping Volume",
						type: "range",
						min: 0,
						max: 100,
						step: 1,
						default: 100,
					},
					{
						id: "showTime",
						label: "Message Received Time",
						type: "boolean",
						default: true
					},
					{
						id: "showSpam",
						label: "Show Spam Messages",
						type: "boolean",
						default: false
					},
					{
						id: "hideUnwanted",
						label: "Mark Ignored Words as spoiler",
						type: "boolean",
						default: true
					},
					{
						id: "fontSize",
						label: "Message Font Size",
						type: "number",
						min: 0,
						max: 10,
						step: 0.1,
						default: 1.5
					},
					{
						id: "chatOpacity",
						label: "Chat Opacity (%)",
						type: "range",
						min: 10,
						max: 100,
						step: 5,
						default: 100,
					},
					{
						id: "maxMessages",
						label: "Max Messages Per Channel (0 = unlimited)",
						type: "number",
						max: 5000,
						step: 50,
						default: 0
					},
					{
						id: "pingChat",
						label: "Copy all ping messages on the ping chat",
						type: "boolean",
						default: true
					},
					{
						id: "alwaysTabsPM",
						label: "Always create tabs for PMs",
						type: "boolean",
						default: false
					},
					{
						id: "defaultPmChat",
						label: "Default PM Chat Tab",
						type: "select",
						options: [
							{ value: "whisper", label: "Whisper" },
							{ value: "local", label: "Local" },
							{ value: "global", label: "Global" },
						],
						default: "whisper"
					},
					{
						id: "lvlChat",
						label: "Total Level Chat (0 = deactivated)",
						type: "number",
						max: 2000,
						step: 1,
						default: 0
					},
					{
						id: "fetchLevels",
						label: "Fetch Player Lvls",
						type: "btn",
						text: "Fetch",
						func: () => { FlatMMOPlus.plugins.flatChat.fetchTotalLvls }
					},
					{
						id: "ignoredLvlPlayers",
						label: "Players That are Exempt From LvL Requirement",
						type: "list",
						default: ["dounbot", "santabot"]
					},
					{
						id: "shortcuts",
						label: "Shortcuts List (Use the key between [])",
						type: "object",
						default: { gz: "gratz" },
						key: "Shortcut",
						value: "Message"
					},
					{
						id: "nicknames",
						label: "Nicknames List",
						type: "object",
						default: { dounbot2: "dounbot", felipewolf: "Liam" },
						key: "Username",
						value: "Nickname"
					},
					{
						id: "ignoredPlayers",
						label: "Players Ignored",
						type: "list",
						default: []
					},
					{
						id: "ignoredWords",
						label: "Blocked Words",
						type: "list",
						default: []
					},
					{
						id: "watchedPlayers",
						label: "Watched Players",
						type: "list",
						default: []
					},
					{
						id: "watchedWords",
						label: "Watched Words",
						type: "list",
						default: []
					}
				]
			});

			/** @type {HTMLDivElement} */
			this.fcElement = null;

			/** @type {Set<string>} */
			this.defaultChannels = new Set(["channel_local", "channel_global", "channel_pings", "channel_whisper"])

			/** @type {Record<string, Channel>} */
			this.channels = {};
			/** @type {string} */
			this.currentChannel = "channel_local";

			//This is for messages received before the chat loads
			/** @type {ChatData[]} */
			this.messagesWaiting = [];

			//This is for the up and down arrows feature
			/** @type {string[]} */
			this.chatHistory = [];
			/** @type {number} */
			this.historyPosition = -1;

			/** @type {boolean} */
			this.ignoreClick = false;

			/** @type {string} */
			this.lastPM = ""; //Used for /r

			/** @type {Set<string>} */
			this.playerWithTotalLvl = new Set();
		}


		onConfigsChanged() {
			this.changedConfigs.forEach(config => {
				switch (config) {
					case "pingVolume": {
						ding.volume = this.config.pingVolume / 100;
					} break;
					case "fontSize": {
						this.fcElement.querySelector("#flatChatChannels").style.setProperty("--fc-messageFontSize", this.config.fontSize + "rem");
					} break;
					case "theme": {
						this.fcElement.classList.forEach(className => {
							if (className.startsWith("flatChatTheme-")) {
								this.fcElement.classList.remove(className);
							}
						})
						this.fcElement.classList.add("flatChatTheme-" + this.config.theme);
					} break;
					case "pingChat": {
						if (this.config.pingChat) {
							this.fcElement.querySelector(".flatChatTab[data-channel='channel_pings']").classList.remove("displaynone")
						} else {
							this.fcElement.querySelector(".flatChatTab[data-channel='channel_pings']").classList.add("displaynone")
						}
					} break;
					case "defaultPmChat": {
						if (this.config.defaultPmChat === "whisper") {
							this.fcElement.querySelector(".flatChatTab[data-channel='channel_whisper']").classList.remove("displaynone")
						} else {
							this.fcElement.querySelector(".flatChatTab[data-channel='channel_whisper']").classList.add("displaynone")
						}
					} break;
					case "chatWidth": {
						this.fcElement.style.setProperty("--fc-chatWidth", this.config.chatWidth + "%");
					} break;
					case "chatHeight": {
						this.fcElement.style.setProperty("--fc-chatHeight", this.config.chatHeight + "px");
					} break;
					case "chatPosition": {
						this.configurePosition()
					} break;
					case "hideCloseBtn": {
						const closeBtn = this.fcElement.querySelector("#flatChatCloseBtn");
						closeBtn.style.display = this.config.hideCloseBtn ? "none" : "";
					} break;
					case "chatOpacity": {
						this.fcElement.style.setProperty("--fc-chatOpacity", this.config.chatOpacity / 100);
						if (this.config.chatOpacity < 100) {
							this.fcElement.classList.add("flatChatDimmed");
						} else {
							this.fcElement.classList.remove("flatChatDimmed");
						}
					} break;
					case "lvlChat": {
						if (this.config.lvlChat !== 0) {
							this.fetchTotalLvls()
						}
					} break;
					case "ignoredLvlPlayers": {
						const list = localStorage.getItem("FlatChat-LastFetchList");
						if (!list) {
							this.fetchTotalLvls();
							break;
						}
						this.playerWithTotalLvl = new Set(JSON.parse(list))
						this.playerWithTotalLvl.add(Globals.local_username);
						this.config.ignoredLvlPlayers.forEach(p => this.playerWithTotalLvl.add(p))
					} break;
				}
			})
		}


		onLogin() {
			this.removeOriginalChat();
			this.addStyle();
			this.addUI();
			this.loadChannels();
			this.switchChannel("local", false);
			this.messagesWaiting.forEach((message) => {
				if (message.username === "") {
					this.showServerMessage(message);
					return
				}
				this.showMessage(message);
			});
			this.defineCommands();
			ding.volume = this.config.pingVolume / 100;

			this.channels.local.innerHTML = document.getElementById("chat").innerHTML;

			if (this.config.lvlChat !== 0) {
				const lastFetch = Number(localStorage.getItem("FlatChat-LastFetch"));
				const list = localStorage.getItem("FlatChat-LastFetchList");
				if (Date.now() - lastFetch >= 86400000 || !list) {
					this.fetchTotalLvls()
				} else {
					this.playerWithTotalLvl = new Set(JSON.parse(list))
					this.playerWithTotalLvl.add(Globals.local_username);
					this.config.ignoredLvlPlayers.forEach(p => this.playerWithTotalLvl.add(p))
				}
			}
		}

		/**
		 * @param {ChatData} data
		 */
		onChat(data) {
			if (data.yell) {
				data.channel = "channel_global";
			} else {
				data.channel = "channel_local";
			}

			if (data.username === "" && data.color === "white") {
				data.color = "server"
			};

			if (FlatMMOPlus.version < "1.6" && data.color === "pink" && data.message.startsWith("[PM")) {
				let match = data.message.match(/\[PM (?:to|from) (.*?)\](.*)/);
				if (match) {
					if (data.message.startsWith("[PM to")) {
						data.color = "pmSent";
					} else {
						data.color = "pmReceived";
					}
					data.username = match[1].trim().replaceAll(" ", "_");
					data.message = match[2].trim();
					if (this.config.ignoredPlayers.includes(data.username)) {
						return
					}
					if (this.config["alwaysTabsPM"] && !this.channels["private_" + data.username]) {
						this.newChannel(data.username, true)
					}
					data.channel = this.channels["private_" + data.username] ? "private_" + data.username : "channel_" + this.config.defaultPmChat;
					this.lastPM = data.username;
				} else {
					console.warn("There was something wrong with this pm:", data.message)
				}
			};

			if (FlatMMOPlus.loggedIn) {
				if (data.username === "") {
					this.showServerMessage(data);
					return
				}
				this.showMessage(data);
			} else {
				this.messagesWaiting.push(data);
			}
		}

		/**
		 * @param {ChatData} data
		 */
		onPM(data) {
			if (data.pm === "sent") {
				data.color = "pmSent";
			} else {
				data.color = "pmReceived";
			}

			if (this.config.ignoredPlayers.includes(data.username)) {
				return
			}

			if (this.config["alwaysTabsPM"] && !this.channels["private_" + data.username]) {
				this.newChannel(data.username, true)
			}
			const privateChannel = "private_" + data.username
			data.channel = this.channels[privateChannel] ? privateChannel : "channel_" + this.config.defaultPmChat;
			this.lastPM = data.username;

			if (FlatMMOPlus.loggedIn) {
				this.showMessage(data);
			} else {
				this.messagesWaiting.push(data);
			}
		}

		removeOriginalChat() {
			add_to_chat = function () { };
			refresh_chat_div = function () { };
			paint_chat = function () { };
			document.getElementById("chat").style.display = "none";
			document.querySelector(".chat-input").style.display = "none"

			window.FlatMMOPlus.registerCustomChatCommand(["clear", "clean"], (command, data = '') => {
				this.fcElement.querySelector(`#flatChatChannels [data-channel=${FlatMMOPlus.plugins.flatChat.currentChannel}]`).innerHTML = "";
			}, `Clears all messages in chat.`);

			const oldLocalMute = add_local_mute;
			add_local_mute = (user) => {
				oldLocalMute(user);
				this.watchIgnorePlayersWords("ignoredPlayers", user);
			}

			FlatMMOPlus.__proto__.showWarning = function (message, color = "aquamarine") {
				const data = {
					username: "",
					tag: "none",
					sigil: "none",
					color: color,
					message: message,
					yell: false,
					channel: FlatMMOPlus.plugins.flatChat.currentChannel
				}
				FlatMMOPlus.plugins.flatChat.showServerMessage(data, true);
			}

			FlatMMOPlus.deleteHotkey("Enter")
		}

		addStyle() {
			const style = document.createElement("style");
			style.innerHTML = `
			#flatChat {
				position: absolute;
				width: var(--fc-chatWidth, 50%);
				background-color: var(--fc-chatBackground);
				border-radius: 0 0 3% 3%;
				user-select: text;
			}
			#flatChatExpandBtn{
				width: 2rem;
				cursor: pointer;
			}
			#flatChatTopBar {
				background-color: var(--fc-topBarBackground);
				display: flex;
				flex-direction: row;
				justify-content: space-between;
				color: var(--fc-tabsTextColor);
				fill: var(--fc-tabsTextColor);
			}
			#flatChatTabs {
				display: flex;
				flex-direction: row;
				font-size: var(--fc-tabFontSize, 1rem);
			}
			.flatChatTab {
				background-color: var(--fc-tabsBackground);
				position: relative;
				border-radius: 15% 15% 0 0;
				margin-right: 1px;
				padding: 0.375rem;
				&:hover {
					background-color: var(--fc-hoverTabBackground);
					cursor: pointer;
				}
			}
			.flatChatTabActive {
				background-color: var(--fc-activeTabBackground);
			}
			.flatChatUnread {
				position: absolute;
				right: 10%;
				top: 0;
				background-color: var(--fc-unreadMessagesBackground);
				color: var(--fc-unreadMessagesTextColor);
				padding: 0 0.3rem;
				border-radius: 0.5rem;
			}
			#flatChatChannels {
				height: var(--fc-chatHeight, 150px);
				font-size: var(--fc-messageFontSize, 1rem);
			}
			.flatChatChannel {
				width: 100%;
				height: 100%;
				overflow-y: auto;
				scrollbar-width: thin;
			}
			/*messages*/
			.flatChatChannel div {
				overflow-wrap: anywhere;
				color: var(--fc-regularMessageColor);

				span {
					margin-left: 5px;
				}
			}
			.flatChatChannel div:nth-child(even) {
				background-color: var(--fc-evenMessageBackground, var(--fc-chatBackground));
			}
			.flatChatChannel div:nth-child(odd) {
				background-color: var(--fc-oddMessageBackground, var(--fc-chatBackground));
			}
			.fc-timestamp {
				color: var(--fc-messageTimeColor);
			}
			.fc-playerName {
				color: var(--fc-messageSenderUsernameColor);
			}
			
			#flatChat.flatChatDimmed {
				opacity: var(--fc-chatOpacity, 1);
				transition: opacity 0.2s ease;
			}
			#flatChat.flatChatDimmed:hover,
			#flatChat.flatChatDimmed:focus-within {
				opacity: 1 !important;
			}`
			document.head.append(style);
		}

		addUI() {
			this.fcElement = document.createElement("div");
			this.fcElement.className = "chat";
			this.fcElement.style.cssText = "position: absolute;top: 668px;transform: scale(1);opacity: 0.6;";
			this.fcElement.id = "chatPlus";
			this.fcElement.style.setProperty("--fc-messageFontSize", this.config.fontSize + "rem")
			this.fcElement.style.setProperty("--fc-chatOpacity", this.config.chatOpacity / 100);

			if (this.config.chatOpacity < 100) {
				this.fcElement.classList.add("flatChatDimmed");
			}

			document.getElementById("chat").insertAdjacentElement("beforebegin", this.fcElement);

			chat_ele.remove()
			chat_ele = document.createElement("input");
			chat_ele.id = "chatPlusInput";
			chat_ele.className = "chat-text-input";
			chat_ele.placeholder = `${Globals.local_username}: `;
			chat_ele.style.pointerEvents = "none";

			const channelsDiv = this.fcElement.querySelector("#flatChatChannels");

			channelsDiv.onwheel = (event) => {
				this.scrollChannel(event);
			}

			this.fcElement.addEventListener("keydown", (e) => {
				//Switch back and forth between channels with tab and shift+tab
				if (e.key === "Tab" && e.target.closest('#flatChat')) {
					e.preventDefault();
					let sibling = null;
					if (e.shiftKey) {
						sibling = this.fcElement.querySelector(".flatChatTabActive").previousElementSibling || this.fcElement.querySelector("#flatChatTabs").lastElementChild;
					} else {
						sibling = this.fcElement.querySelector(".flatChatTabActive").nextElementSibling || this.fcElement.querySelector("#flatChatTabs").firstElementChild;
					}
					const channel = sibling.dataset.channel
					const match = channel.match(/(.*?)_(.*)/);
					if (match) {
						const type = match[1];
						const channel = match[2];
						this.switchChannel(channel, type === "private")
					}
					return;
				}

				if (documentElement.activeElement === chat_ele) {
					if (e.key === "Enter") {
						if (has_modal_open()) return;
						this.sendMessage();
					}

					//Navigate between sent messages
					if (e.key === "ArrowUp" && chat_ele.selectionStart === 0) {
						if (this.historyPosition + 1 === this.chatHistory.length) { return }
						chat_ele.value = this.chatHistory[++this.historyPosition] || "";
						chat_ele.selectionStart = chat_ele.value.length
					} else if (e.key === "ArrowDown" && chat_ele.selectionStart === chat_ele.value.length) {
						if (this.historyPosition - 1 < -1) { return }
						chat_ele.value = this.chatHistory[--this.historyPosition] || "";
						chat_ele.selectionStart = chat_ele.value.length
					}
				} else if (e.key === "Enter") {
					if (has_modal_open()) return;
					chat_ele.focus({
						preventScroll: true
					})
				}
			}, true)
		}



		defineCommands() {
			window.FlatMMOPlus.registerCustomChatCommand(["players", "who"], (command, data = '') => {
				if (this.currentChannel === "channel_global") {
					Globals.websocket.send('CHAT=/players');
				} else if (this.currentChannel === "channel_local") {
					FlatMMOPlus.showWarning(Object.keys(players).join(", "), "white");
				} else if (this.currentChannel.startsWith("private_")) {
					FlatMMOPlus.showWarning(`${this.currentChannel.slice(8)} & ${Globals.local_username}`, "white");
				}
			}, `Show all players in room or global.`);

			window.FlatMMOPlus.registerCustomChatCommand("detach", (command, data = '') => {
				if (this.config.chatPosition === "detached") {
					this.config.chatPosition = "bottomRight";
					this.saveConfig();
					this.reattach();
				} else {
					this.config.chatPosition = "detached";
					this.saveConfig();
					this.detach();
				}
			}, "Detach/Reattach the chat from the window");

			//Pm will only open a tab if a message is not specified
			window.FlatMMOPlus.registerCustomChatCommand("pm", (command, data = '') => {
				if (data === "") {
					FlatMMOPlus.showWarning("You need to specify the username", "red");
					return;
				}
				const space = data.indexOf(" ");
				if (space <= 0) {
					this.newChannel(data, true);
					this.switchChannel(data, true);
				} else {
					const receiver = data.substring(0, space);
					const message = data.substring(space + 1);

					Globals.websocket.send(`CHAT=/pm ${receiver} ${message}`);
				}
			}, `Send a private message to someone.<br><strong>Usage:</strong> /pm [username] [message]`);

			window.FlatMMOPlus.registerCustomChatCommand("r", (command, data = '') => {
				if (this.lastPM === "") {
					return
				}
				if (data === "") {
					this.newChannel(this.lastPM, true);
					this.switchChannel(this.lastPM, true);
					return;
				}
				const receiver = this.lastPM;
				const message = data;
				Globals.websocket.send(`CHAT=/pm ${receiver} ${message}`);
			}, `Auto respond the last pm.`);

			//pm* will always open a new tab
			window.FlatMMOPlus.registerCustomChatCommand("pm*", (command, data = '') => {
				if (data === "") {
					FlatMMOPlus.showWarning("You need to specify the username", "red");
					return;
				}
				const space = data.indexOf(" ");
				if (space <= 0) {
					this.newChannel(data, true);
					this.switchChannel(data, true);
				} else {
					const receiver = data.substring(0, space);
					const message = data.substring(space + 1);
					this.newChannel(receiver, true);
					this.switchChannel(receiver, true);
					Globals.websocket.send(`CHAT=/pm ${receiver} ${message}`);
				}
			}, `Opens a private channel in a new tab.<br><b>Usage:</b>/pm* [username] <message (optional)>`);

			window.FlatMMOPlus.registerCustomChatCommand("page", (command, data = '') => {
				if (data === "") {
					window.open(`https://flatstats.ravenwoodsoftware.org/player/${Globals.local_username}`, "_blank")
					return;
				}
				window.open(`https://flatstats.ravenwoodsoftware.org/player/${data}`, "_blank");
			}, `Opens the Player Profile Page in a new tab.<br><b>Usage:</b>/page [username]`);

			window.FlatMMOPlus.registerCustomChatCommand("profile", (command, data = '') => {
				if (data === "") {
					FlatMMOPlus.showWarning("You need to specify the username", "red");
					return;
				}
				Globals.websocket.send("RIGHT_CLICKED_PLAYER=" + data.replaceAll("_", " "));
			}, `Opens the player profile.<br><b>Usage:</b>/profile [username]`);

			window.FlatMMOPlus.registerCustomChatCommand("leave", (command, data = '') => {
				if (data === "") {
					this.closeChannel();
					return;
				};
				if (data in this.channels) {
					this.closeChannel(data);
				};
			}, `Closes a chat tab.<br><b>Usage:</b>/leave <channel (optional)>`);
		}

		newChannel(channel, isPrivate) {
			const channelName = (isPrivate ? "private_" : "channel_") + channel;
			if (this.channels[channelName]) { return };

			const tabBtn = document.createElement("div");
			tabBtn.className = "flatChatTab";
			tabBtn.setAttribute("data-channel", channelName);
			tabBtn.innerHTML = `<span class="flatChatTabName">${channel.replaceAll("_", " ")}</span>
				<div class="flatChatUnread"></div>`
			this.fcElement.querySelector("#flatChatTabs").appendChild(tabBtn);

			tabBtn.onclick = () => {
				this.switchChannel(channel, isPrivate);
			}

			const channelDiv = document.createElement("div");
			channelDiv.className = "flatChatChannel";
			channelDiv.setAttribute("data-channel", channelName);
			channelDiv.style.display = "none";
			this.fcElement.querySelector("#flatChatChannels").appendChild(channelDiv);

			this.channels[channelName] = {
				name: channel,
				isPrivate,
				autoScroll: true,
				unreadMessages: 0,
				inputText: "",
				lastMessage: "",
				lastSender: "",
				div: channelDiv
			}

			if (isPrivate) {
				channelDiv.insertAdjacentHTML("beforeend",`
				<div class="fc-lvlUpMessages"><strong>${this.getDateStr()}</strong><span>New chat with ${channel}</span></div>`)
				//Removes pms from default pm chat and send to the new channel
				this.fcElement.querySelectorAll(`[data-channel=${this.config.defaultPmChat}] .fc-pmReceivedMessages,.fc-pmSentMessages`).forEach(el => {
					const match = el.innerText.match(/(?:>|<) (?:\[[0-9][0-9]:[0-9][0-9]])?(.*?):/)
					if (match && match[1] === channel) {
						channelDiv.appendChild(el);
					}
				})
			}
			this.saveChannels();
		}

		closeChannel(channel) {
			const oldChannel = channel || this.currentChannel;
			if (this.defaultChannels.has(oldChannel)) {
				return;
			}

			this.switchChannel("local", false);

			delete this.channels[oldChannel];
			this.fcElement.querySelector(`#flatChatTabs [data-channel=${oldChannel}]`).remove();
			this.fcElement.querySelector(`#flatChatChannels [data-channel=${oldChannel}]`).remove();

			this.saveChannels();
		}

		saveChannels() {
			const channels = Object.keys(this.channels);
			localStorage.setItem("flatChat-channels", JSON.stringify(channels))
		}

		loadChannels() {
			const channels = JSON.parse(localStorage.getItem("flatChat-channels") || '["channel_local","channel_global","channel_pings","channel_whisper"]');

			//It should not be possible to remove default channels, but just in case
			this.defaultChannels.forEach(channel => {
				if (!channels.includes(channel)) {
					channels.push(channel)
				}
			})
			channels.forEach(channel => {
				const match = channel.match(/(.*?)_(.*)/);
				if (match) {
					const type = match[1];
					const name = match[2];
					this.newChannel(name, type === "private");
				}
			})

			//Pings and Whisper chats are only shown if active
			if (this.config.pingChat === false) {
				this.channels.channel_pings.div.classList.add("displaynone");
			}
			if (this.config.defaultPmChat !== "whisper") {
				this.channels.channel_pings.div.classList.add("displaynone");
			}

			this.fcElement.querySelector(`.flatChatChannel[data-channel=channel_pings]`).addEventListener("click", async (e) => {
				const message = e.target.closest("[data-mid]");
				if (message) {
					const id = message.dataset.mid;
					const channelName = message.dataset.channelname;
					const isPrivate = channelName.slice(0, 7) === "private";
					const channel = channelName.slice(8);

					this.switchChannel(channel, isPrivate)
					this.fcElement.querySelector(`[data-omid="${id}"]`)?.scrollIntoView();
				}
			});
		}

		switchChannel(channel, isPrivate) {
			const input = this.fcElement.querySelector("#flatChatInput");
			//remove old
			this.fcElement.querySelector(`.flatChatTab[data-channel=${this.currentChannel}]`).classList.remove("flatChatTabActive");
			this.fcElement.querySelector(`.flatChatChannel[data-channel=${this.currentChannel}]`).style.display = "none";
			this.channels[this.currentChannel].inputText = input.value;

			//update current chat
			const newChannel = (isPrivate ? "private_" : "channel_") + channel
			//Makes sure the channel exists
			if (!this.channels[newChannel]) {
				newChannel = "channel_local"
			};
			this.currentChannel = newChannel;

			//Removes unreadMessages number
			this.channels[this.currentChannel].unreadMessages = 0;
			const unreadDiv = this.fcElement.querySelector(`.flatChatTab[data-channel=${this.currentChannel}] .flatChatUnread`);
			unreadDiv.style.visibility = "hidden";

			//Change auto scroll icon
			const autoScroll = this.channels[this.currentChannel].autoScroll;
			this.fcElement.querySelector("#flatChatAutoScroll" + autoScroll).className = "";
			this.fcElement.querySelector("#flatChatAutoScroll" + !autoScroll).className = "displaynone";

			//shows the new chat
			this.fcElement.querySelector(`.flatChatTab[data-channel=${this.currentChannel}]`).classList.add("flatChatTabActive");
			const messageArea = this.fcElement.querySelector(`.flatChatChannel[data-channel=${this.currentChannel}]`);
			messageArea.style.display = "block";
			input.value = this.channels[this.currentChannel].inputText;

			//Auto scrolls if needed
			if (this.channels[this.currentChannel].autoScroll) {
				messageArea.scrollTop = messageArea.scrollHeight;
			}
		}

		scrollChannel(e) {
			//Zoom in/out chat messages
			if (e.shiftKey) {
				let size = this.config.fontSize || 1
				if (e.deltaY < 0) {
					size = parseFloat((size + 0.1).toFixed(1));
				} else {
					size = parseFloat((size - 0.1).toFixed(1));
				}
				this.fcElement.style.setProperty("--fc-messageFontSize", size + "rem")
				this.config.fontSize = size;
				this.saveConfig();
				return;
			}
		}

		watchIgnorePlayersWords(type, word) {
			//type can be watchedWords, ignoredWords, watchedPlayers, ignoredPlayers
			//Warning first because of the ignoredWord list
			FlatMMOPlus.showWarning(word + " added to " + type + " list");
			this.config[type].push(word)
			this.saveConfig();
		}

		updateUnread(channel) {
			if (channel !== this.currentChannel) {
				const unreadMessages = ++this.channels[channel].unreadMessages;
				const unreadDiv = this.fcElement.querySelector(`.flatChatTab[data-channel=${channel}] .flatChatUnread`);
				unreadDiv.innerText = unreadMessages
				unreadDiv.style.visibility = "visible";
			}
		}

		//Server messages don't require some of the checks, most is the same as user messages, but I think it is better to have them as different functions now
		showServerMessage(data, html = false) {
			// data = {
			//     username: "",
			//     tag: "none",
			//     sigil: "none",
			//     color: "white",
			//     message: "oi gente",
			//     yell: false,
			//     channel: "channel_local"
			//     channel: "private_dounford"
			//     usernameColor: "red"
			// }

			//If for some reason the channel does not exist
			if (!data.channel in this.channels) {
				data.channel = "channel_local"
			}

			let message = data.message;

			for (const not in textToNotification) {
				if (message.includes(textToNotification[not].blocked)) {
					this.updateNotification(message, not);
					this.showNotification(not);
					return;
				}
			}

			let messageContainer = document.createElement('div');

			if (messageColors[data.color]) {
				messageContainer.className += " fc-" + messageColors[data.color]
			} else {
				//In case a color that doesn't has a variable yet is used
				messageContainer.style.color = data.color || "white";
			}

			//Message reiceived time [12:43]
			if (this.config.showTime) {
				const timeStrong = document.createElement("strong");
				timeStrong.className = "fc-timestamp"
				timeStrong.innerHTML = this.getDateStr();
				messageContainer.appendChild(timeStrong);
			}

			//For now it will never use html, but maybe Smitty changes something in the future
			const messageSpan = document.createElement('span');
			if (html) {
				messageSpan.innerHTML = message;
			} else {
				messageSpan.innerText = message;
			}

			//I find it hard to believe that the server will ever send links, but just in case...
			messageSpan.innerHTML = anchorme({
				input: messageSpan.innerHTML,
				options: {
					attributes: {
						target: "_blank",
						class: "detected"
					}
				},
			});

			//If the message contains any ignored word it will ignore the message or mark as spoiler
			if (this.config.ignoredWords.some(word => message.includes(word))) {
				if (this.config["hideUnwanted"]) {
					messageSpan.style.cursor = "pointer";
					messageSpan.classList.add("flatChatHidden");
					messageSpan.onclick = () => {
						messageSpan.classList.toggle("flatChatHidden")
					}
				} else {
					return;
				}
			}

			messageContainer.appendChild(messageSpan);

			const messageArea = this.fcElement.querySelector(`#flatChatChannels [data-channel=${data.channel}]`);
			messageArea.appendChild(messageContainer);

			//Trim old messages if over the limit
			if (this.config.maxMessages > 0) {
				console.log(this.config.maxMessages)

				while (messageArea.children.length > this.config.maxMessages) {
					messageArea.removeChild(messageArea.firstElementChild);
				}
			}

			//Update the unread messages number if needed
			this.updateUnread(data.channel);

			if (this.channels[data.channel].autoScroll) {
				messageArea.scrollTop = messageArea.scrollHeight;
			}
		}

		showMessage(data, html = false) {
			// data = {
			//     username: "dounford",
			//     tag: "none",
			//     sigil: "none",
			//     color: "white",
			//     message: "oi gente",
			//     yell: false,
			//     channel: "channel_local"
			//     channel: "private_dounford"
			//     usernameColor: "red"
			// }

			//In case there is a minimun lvl set it will ignore low level players
			if (this.config.lvlChat !== 0 && !this.playerWithTotalLvl.has(data.username)) return;

			//If for some reason the channel does not exist
			if (!data.channel in this.channels) {
				data.channel = "channel_local"
			}

			let message = data.message;

			//This should prevent some spam to show
			const lastSender = this.channels[data.channel]?.lastSender || "";
			const lastMessage = this.channels[data.channel]?.lastMessage || "";
			if (lastSender === data.username && lastMessage === data.message && !this.getConfig("showSpam")) {
				return;
			}

			//If the message sender is blocked the message will be ignored
			if (this.config.ignoredPlayers.includes(data.username)) {
				return;
			}

			let messageContainer = document.createElement('div');

			//Ping if any watched word is present or if the message contains the username
			//Doesn't ping if it is yours message
			const isMention = message.includes("@" + Globals.local_username);
			const hasWatchedWord = this.config.watchedWords.some(word => message.includes(word));
			let isPing = false;
			if (data.username !== Globals.local_username && (isMention || hasWatchedWord)) {
				isPing = this.config.pingChat;
				messageContainer.className = "fc-pingMessages";
				//Ignore ping is just about the sound
				if (!this.config.ignorePings) {
					ding.play();
				}
			}

			if (data.color && data.color !== "white" && data.color !== "grey") {
				if (messageColors[data.color]) {
					messageContainer.className += " fc-" + messageColors[data.color]
				} else {
					//In case a color that doesn't has a variable yet is used
					messageContainer.style.color = data.color;
				}
			}

			//Message reiceived time [12:43]
			if (this.config.showTime) {
				const timeStrong = document.createElement("strong");
				timeStrong.className = "fc-timestamp"
				timeStrong.innerHTML = this.getDateStr();
				messageContainer.appendChild(timeStrong);
			}

			if (data.tag && data.tag !== "none") {
				let tag = document.createElement("span");

				//Temporary fix, I will have these ifs here instead of using the ternary just to make sure it won't break when Smitty fix it on vanilla
				if (data.tag === "investor_plus") data.tag = "investor-plus"
				if (data.tag === "investor_gold") data.tag = "investor-gold"

				tag.innerText = data.tag === "investor-gold" ? "GOLD INVESTOR" : data.tag === "investor-plus" ? "INVESTOR" : data.tag === "moderator" ? "MOD" : data.tag.toUpperCase();

				tag.classList.add("chat-tag-" + data.tag);
				messageContainer.appendChild(tag);
			}

			if (data.sigil && data.sigil !== "none") {
				const sigilImg = new Image();
				sigilImg.className = "chatSigil"

				if (IPSigils.has(data.sigil)) {
					//I'm using IP sigils for now, FMMO sigils have terrible resolution
					sigilImg.src = "https://cdn.idle-pixel.com/images/" + data.sigil.slice(10);
				} else {
					sigilImg.src = "https://flatmmo.com/" + data.sigil;
				}

				messageContainer.appendChild(sigilImg);
			}

			let isPm = data.channel.startsWith("private_");

			if (data.username) {
				const senderStrong = document.createElement("strong");
				let username = data.username.replaceAll("_", " ");
				if (isPm && data.color === "pmSent") {
					username = Globals.local_username;
				}
				username = this.config.nicknames[username] || username;
				senderStrong.innerText = username + ":";
				senderStrong.className = "fc-playerName";
				senderStrong.setAttribute("data-sender", data.username.replaceAll(" ", "_"));
				messageContainer.appendChild(senderStrong);

				if (this.config.watchedPlayers.includes(data.username) && !isPm) {
					messageContainer.className = "fc-pingMessages";
				}
			} else {
				for (const not in textToNotification) {
					if (message.includes(textToNotification[not].blocked)) {
						this.updateNotification(message, not);
						this.showNotification(not);
						return;
					}
				}
			}

			const messageSpan = document.createElement('span');
			const match = message.match(/My (.*?) level is: (.*?) \((.*?) xp\)/);
			if (match) {
				const [_, skill, level, xp] = match;
				this.createLevelTooltip(messageSpan, this.toTitleCase(skill), level, xp);
			} else if (html) {
				messageSpan.innerHTML = message;
			} else {
				messageSpan.innerText = message;
			}

			messageSpan.innerHTML = anchorme({
				input: messageSpan.innerHTML,
				options: {
					attributes: {
						target: "_blank",
						class: "detected"
					}
				},
			});

			//If the message contains any ignored word it will ignore the message or mark as spoiler
			if (this.config.ignoredWords.some(word => message.includes(word))) {
				if (this.config["hideUnwanted"]) {
					messageSpan.style.cursor = "pointer";
					messageSpan.classList.add("flatChatHidden");
					messageSpan.onclick = () => {
						messageSpan.classList.toggle("flatChatHidden")
					}
				} else {
					return;
				}
			}
			messageContainer.appendChild(messageSpan);

			const messageArea = this.fcElement.querySelector(`#flatChatChannels [data-channel=${data.channel}]`);
			messageArea.appendChild(messageContainer);
			//Clones the message on the ping channel
			if (isPing) {
				const pingElement = messageContainer.cloneNode(true);
				pingElement.className = ""; //Every message is a ping, there is no reason to highlight them

				const mid = Date.now();
				messageContainer.setAttribute("data-omid", mid);
				pingElement.setAttribute("data-mid", mid);
				pingElement.setAttribute("data-channelname", data.channel);

				const pingsArea = this.fcElement.querySelector(`.flatChatChannel[data-channel=channel_pings]`);
				pingsArea.appendChild(pingElement);
				if (this.config.maxMessages > 0) {
					console.log(this.config.maxMessages)
					while (pingsArea.children.length > this.config.maxMessages) {
						pingsArea.removeChild(pingsArea.firstElementChild);
					}
				}

				//Update the unread messages number if needed
				if (this.currentChannel !== "channel_pings") {
					this.updateUnread("channel_pings");
				}
			}

			//Trim old messages if over the limit
			if (this.config.maxMessages > 0) {
				while (messageArea.children.length > this.config.maxMessages) {
					messageArea.removeChild(messageArea.firstElementChild);
				}
			}

			if (data.channel !== this.currentChannel) {
				//Update the unread messages number if needed
				this.updateUnread(data.channel);
			}

			if (this.channels[data.channel].autoScroll) {
				messageArea.scrollTop = messageArea.scrollHeight;
			}

			this.channels[data.channel].lastSender = data.username;
			this.channels[data.channel].lastMessage = data.message;
		}

		sendMessage() {
			const input = this.fcElement.querySelector("#flatChatInput");
			let message = input.value.trim();
			if (!message) { return };

			//[here] can't be modified, it will always use the current_map id
			message = message.replace("[here]", current_map);
			//This replaces all [shortcuts]
			Object.keys(this.config.shortcuts).forEach(shortcut => message = message.replaceAll(`[${shortcut}]`, this.config.shortcuts[shortcut]));

			input.value = "";
			this.channels[this.currentChannel].inputText = "";

			if (message !== this.chatHistory[0]) {
				this.chatHistory.unshift(message);
			}
			this.historyPosition = -1;


			if (message.startsWith("/")) {
				const space = message.indexOf(" ");
				let command;
				let data;
				if (space <= 0) {
					command = message.substring(1);
					data = "";
				} else {
					command = message.substring(1, space);
					data = message.substring(space + 1);
				}

				if (window.FlatMMOPlus.handleCustomChatCommand(command, data)) {
					return;
				} else {
					Globals.websocket.send('CHAT=' + message);
					return;
				}
			}

			const maxlength = this.currentChannel.startsWith("channel") ? LOCAL_CHAT_MAX_LENGTH - 7 : LOCAL_CHAT_MAX_LENGTH - 17;
			const messageArray = this.divideStringByLength(message, maxlength);
			const isPM = message.startsWith("/pm");
			for (let i = 0; i < messageArray.length; i++) {
				if (this.currentChannel === "channel_whisper" || (isPM && i > 0)) {
					FlatMMOPlus.customChatCommands.r("r", messageArray[i])
				} else if (this.currentChannel === "channel_local") {
					Globals.websocket.send('CHAT=' + messageArray[i]);
				} else if (this.currentChannel === "channel_global") {
					Globals.websocket.send('CHAT=/yell ' + messageArray[i]);
				} else if (this.currentChannel.startsWith("private_")) {
					const username = this.currentChannel.slice(8);
					Globals.websocket.send(`CHAT=/pm ${username} ${messageArray[i]}`);
				}
			}
		}

		//Utilities functions
		getDateStr(timestamp) {
			const date = timestamp ? new Date(timestamp) : new Date();
			const hour = date.getHours() < 10 ? "0" + date.getHours() : date.getHours();
			const min = date.getMinutes() < 10 ? "0" + date.getMinutes() : date.getMinutes();
			const dataStr = '[' + hour + ':' + min + ']'
			return dataStr;
		}

		toCamelCase(str) {
			if (!str || typeof str !== 'string') {
				return '';
			}

			const words = str.split(/[\s_-]+/);

			const camelCaseWords = words.map((word, index) => {
				if (index === 0) {
					return word.toLowerCase();
				} else {
					return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
				}
			});

			return camelCaseWords.join('');
		}

		toTitleCase(str) {
			const result = str.replace(/([A-Z])/g, " $1");
			return result.charAt(0).toUpperCase() + result.slice(1)
		}

		divideStringByLength(str, l, delimiterChat = " ") {
			const strs = [];
			while (str.length > l) {
				let pos = str.substring(0, l).lastIndexOf(delimiterChat);
				pos = pos <= 0 ? l : pos;
				strs.push(str.substring(0, pos));
				let i = str.indexOf(delimiterChat, pos) + 1;
				if (i < pos || i > pos + l)
					i = pos;
				str = str.substring(i);
			}
			strs.push(str);
			return strs;
		}
	}

	const plugin = new VanillaChatPlus();
	FlatMMOPlus.registerPlugin(plugin);

})();