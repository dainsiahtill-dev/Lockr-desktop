import { defineStore } from 'pinia'

export type DriveView = 'drive' | 'shared' | 'favorites' | 'trash' | 'uploads' | 'offline'

export const useUiStore = defineStore('ui', {
  state: () => ({
    sidebarCollapsed: false,
    currentView: 'drive' as DriveView,
  }),

  actions: {
    toggleSidebar() {
      this.sidebarCollapsed = !this.sidebarCollapsed
    },
    setView(view: DriveView) {
      this.currentView = view
    }
  }
})
