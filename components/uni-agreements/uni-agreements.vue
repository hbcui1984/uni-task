<template>
	<view class="root">
		<checkbox-group @change="setAgree" class="checkbox-group">
			<checkbox style="transform: scale(0.7);" :color="skin.primary" />
			<text>同意</text>
		</checkbox-group>
		<view class="item" v-for="(agreement,index) in agreements" :key="index">
			<text class="agreement" @click="navigateTo(agreement)">{{agreement.title}}</text>
			<text class="hint" v-if="hasAnd(agreements,index)">和</text>
		</view>
	</view>
</template>

<script lang="ts">
	import { defineComponent } from 'vue'

	type Agreement = { url: string; title: string }
	type AgreementApp = { globalData: { config: { about: { agreements?: Agreement[] } } } }

	export default defineComponent({
		name:"uni-agreements",
		emits: { setAgree: (_agreed: boolean) => true },
		computed:{
			agreements(): Agreement[] {
				return getApp<AgreementApp>().globalData.config.about.agreements || []
			}
		},
		methods:{
			navigateTo({ url, title }: Agreement): void {
				uni.navigateTo({
					url: '/pages/common/webview/webview?url='+url+'&title='+title,
					success: res => {},
					fail: () => {},
					complete: () => {}
				});
			},
			hasAnd(agreements: Agreement[], index: number): boolean {
				return agreements.length-1>index
			},
			setAgree(): void {
				this.isAgree = !this.isAgree
				this.$emit('setAgree',this.isAgree)
			}
		},
		data() {
			return {
				isAgree:false
			};
		}
	})
</script>

<style lang="scss" scoped>
/* #ifndef APP-NVUE */
view{
	display: flex;
	box-sizing: border-box;
	flex-direction: column;
}
/* #endif */
.root{
	flex-direction: row;
	align-items: center;
	font-size: 28rpx;
	color: #8a8f8b;
}
.checkbox-group{
	align-items: center;
	display: flex;
	flex-direction: row;
}
.item{
	flex-direction: row;
}
.agreement{
	color:#04498c;
}
</style>
