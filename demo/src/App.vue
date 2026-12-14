<script setup lang="ts">
import { ref } from 'vue'
import {
  demoState,
  discountToolEnabled,
  modelContextDetected,
  registeredToolNames,
  toggleDiscountTool,
} from './webmcp/tools'

const searchQuery = ref('')
const searchCategory = ref('all')

function handleSearchSubmit(): void {
  demoState.searchResult = `Searched "${searchQuery.value || '*'}" in [${searchCategory.value}]`
}
</script>

<template>
  <div
    class="min-h-screen px-4 py-10 transition-colors"
    :class="demoState.darkCard ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'"
  >
    <div class="mx-auto max-w-4xl space-y-6">
      <!-- Header -->
      <header class="flex flex-wrap items-center justify-between gap-4 border rounded-2xl p-6" :class="demoState.darkCard ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'">
        <div>
          <div class="flex items-center gap-2.5">
            <span class="i-ri-device-line text-2xl text-teal-600" />
            <h1 class="text-xl font-bold">
              Your Popup — WebMCP Playground
            </h1>
          </div>
          <p class="mt-1 text-sm opacity-75">
            Open the Your Popup extension (or Side Panel Inspector) to trigger page-registered WebMCP actions.
          </p>
        </div>

        <div
          class="inline-flex items-center gap-2 border rounded-full px-3 py-1 text-xs font-medium"
          :class="modelContextDetected ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600' : 'border-amber-500/30 bg-amber-500/10 text-amber-600'"
        >
          <span class="h-2 w-2 rounded-full" :class="modelContextDetected ? 'bg-emerald-500' : 'bg-amber-500'" />
          <span>{{ modelContextDetected ? 'document.modelContext Active' : 'Install Your Popup or Enable WebMCP' }}</span>
        </div>
      </header>

      <!-- Live Toast Banner -->
      <div
        v-if="demoState.toastMessage"
        class="flex items-center justify-between border border-teal-500/40 rounded-xl bg-teal-500/10 px-4 py-3 text-sm text-teal-600 font-medium"
      >
        <span>{{ demoState.toastMessage }}</span>
        <button type="button" class="text-xs underline" @click="demoState.toastMessage = ''">
          Dismiss
        </button>
      </div>

      <div class="grid gap-6 md:grid-cols-2">
        <!-- User State -->
        <section class="border rounded-2xl p-5 space-y-3" :class="demoState.darkCard ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold tracking-wider uppercase opacity-70">
              Mock User State
            </h2>
            <span v-if="demoState.discountCode" class="rounded bg-amber-500/15 px-2 py-0.5 text-xs text-amber-600 font-mono">
              Coupon: {{ demoState.discountCode }}
            </span>
          </div>

          <div class="grid grid-cols-2 gap-3 text-sm">
            <div class="border rounded-lg p-3" :class="demoState.darkCard ? 'border-slate-800' : 'border-slate-100 bg-slate-50'">
              <div class="text-xs opacity-60">
                Name
              </div>
              <div class="mt-0.5 font-semibold">
                {{ demoState.user.name }}
              </div>
            </div>
            <div class="border rounded-lg p-3" :class="demoState.darkCard ? 'border-slate-800' : 'border-slate-100 bg-slate-50'">
              <div class="text-xs opacity-60">
                Role
              </div>
              <div class="mt-0.5 font-semibold font-mono">
                {{ demoState.user.role }}
              </div>
            </div>
            <div class="border rounded-lg p-3" :class="demoState.darkCard ? 'border-slate-800' : 'border-slate-100 bg-slate-50'">
              <div class="text-xs opacity-60">
                VIP Status
              </div>
              <div class="mt-0.5 font-semibold">
                {{ demoState.user.isVip ? 'VIP Member' : 'Standard' }}
              </div>
            </div>
            <div class="border rounded-lg p-3" :class="demoState.darkCard ? 'border-slate-800' : 'border-slate-100 bg-slate-50'">
              <div class="text-xs opacity-60">
                Credits
              </div>
              <div class="mt-0.5 font-semibold font-mono">
                {{ demoState.user.credits }}
              </div>
            </div>
          </div>

          <div class="flex items-center justify-between border-t pt-3 text-xs" :class="demoState.darkCard ? 'border-slate-800' : 'border-slate-100'">
            <span>Dynamic tool (`apply_discount_code`)</span>
            <button
              type="button"
              class="border rounded-md px-2.5 py-1 font-medium transition-colors"
              :class="discountToolEnabled ? 'border-teal-500 bg-teal-600 text-white' : 'border-slate-300 opacity-75'"
              @click="toggleDiscountTool(!discountToolEnabled)"
            >
              {{ discountToolEnabled ? 'Registered (Click to Abort)' : 'Unregistered (Click to Register)' }}
            </button>
          </div>
        </section>

        <!-- Declarative HTML Form Tool -->
        <section class="border rounded-2xl p-5 space-y-3" :class="demoState.darkCard ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'">
          <h2 class="text-sm font-semibold tracking-wider uppercase opacity-70">
            Declarative Form Tool
          </h2>
          <p class="text-xs opacity-70">
            This standard <code class="rounded bg-slate-500/15 px-1">&lt;form toolname="search_catalog"&gt;</code> is automatically discovered by Your Popup.
          </p>

          <form
            toolname="search_catalog"
            tooldescription="Search demo catalog by keyword and category"
            toolautosubmit
            class="space-y-3"
            @submit.prevent="handleSearchSubmit"
          >
            <div>
              <label for="catalog-query" class="mb-1 block text-xs font-medium">
                Search keyword
              </label>
              <input
                id="catalog-query"
                v-model="searchQuery"
                name="query"
                type="text"
                required
                placeholder="e.g. keyboard"
                class="w-full border rounded-lg bg-transparent px-3 py-1.5 text-sm outline-none focus:border-teal-500"
                :class="demoState.darkCard ? 'border-slate-700' : 'border-slate-200'"
              >
            </div>

            <div>
              <label for="catalog-category" class="mb-1 block text-xs font-medium">
                Category
              </label>
              <select
                id="catalog-category"
                v-model="searchCategory"
                name="category"
                class="w-full border rounded-lg bg-transparent px-3 py-1.5 text-sm outline-none focus:border-teal-500"
                :class="demoState.darkCard ? 'border-slate-700' : 'border-slate-200'"
              >
                <option value="all">
                  all
                </option>
                <option value="electronics">
                  electronics
                </option>
                <option value="books">
                  books
                </option>
              </select>
            </div>

            <button type="submit" class="rounded-lg bg-teal-600 px-3 py-1.5 text-xs text-white font-medium hover:bg-teal-700">
              Submit Search Form
            </button>
          </form>

          <div v-if="demoState.searchResult" class="rounded-lg bg-teal-500/10 px-3 py-2 text-xs text-teal-600 font-mono">
            {{ demoState.searchResult }}
          </div>
        </section>

        <!-- Mock Items -->
        <section class="border rounded-2xl p-5 space-y-3" :class="demoState.darkCard ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'">
          <h2 class="text-sm font-semibold tracking-wider uppercase opacity-70">
            Mock Items ({{ demoState.items.length }})
          </h2>
          <ul class="max-h-48 overflow-y-auto space-y-1.5">
            <li
              v-for="item in demoState.items"
              :key="item.id"
              class="flex items-center justify-between border rounded-lg px-3 py-2 text-xs"
              :class="demoState.darkCard ? 'border-slate-800' : 'border-slate-100 bg-slate-50'"
            >
              <span>{{ item.title }}</span>
              <span class="rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] text-teal-600 font-mono">{{ item.category }}</span>
            </li>
          </ul>
        </section>

        <!-- Activity & Registered Tools -->
        <section class="border rounded-2xl p-5 space-y-3" :class="demoState.darkCard ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'">
          <h2 class="text-sm font-semibold tracking-wider uppercase opacity-70">
            Activity Log ({{ registeredToolNames.length }} JS tools)
          </h2>
          <ul v-if="demoState.activities.length" class="max-h-48 overflow-y-auto text-xs space-y-1.5">
            <li
              v-for="act in demoState.activities"
              :key="act.id"
              class="flex items-center justify-between gap-2 border rounded-lg px-3 py-1.5"
              :class="demoState.darkCard ? 'border-slate-800' : 'border-slate-100 bg-slate-50'"
            >
              <span class="truncate">{{ act.message }}</span>
              <span class="shrink-0 text-[10px] font-mono opacity-60">{{ act.time }}</span>
            </li>
          </ul>
          <p v-else class="text-xs opacity-60">
            Waiting for actions triggered via Your Popup...
          </p>
        </section>
      </div>
    </div>
  </div>
</template>
