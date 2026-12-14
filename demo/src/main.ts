import { createApp } from 'vue'
import App from './App.vue'
import { registerDemoWebMcpTools } from './webmcp/tools'
import './style.css'
import 'virtual:uno.css'

void registerDemoWebMcpTools()

createApp(App).mount('#app')
